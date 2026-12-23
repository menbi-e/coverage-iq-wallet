import "server-only";
import { Readable } from "node:stream";
import MailComposer from "nodemailer/lib/mail-composer";
import SMTPConnection from "nodemailer/lib/smtp-connection";

export type MailServer = { host: string; port: number; secure: boolean };
export type Mail = {
  id: string;
  from: { name: string; address: string };
  to: { name: string; address: string };
  subject: string;
  html: string;
  text: string;
};
export type SendResult = { outcome: "sent" | "refused" | "unknown"; error?: string };

/**
 * One logged-in connection to the mail server. It is used directly, instead of
 * through a simple "send mail" call, because we must know if a failed email was
 * certainly not accepted. Only then may it be sent again.
 */
export async function openMailer(server: MailServer, user: string, password: string) {
  const connection = new SMTPConnection({
    ...server,
    requireTLS: !server.secure && server.host !== "127.0.0.1",
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });

  // A late error, after a step has finished, must never crash the server.
  connection.on("error", () => {});

  /** Runs one step, and also stops if the connection breaks during it. */
  const step = (start: (done: (error?: Error | null) => void) => void) =>
    new Promise<void>((resolve, reject) => {
      const finish = (error?: Error | null) => {
        connection.removeListener("error", finish);
        connection.removeListener("end", ended);
        if (error) reject(error);
        else resolve();
      };
      const ended = () => finish(new Error("The connection closed"));
      connection.once("error", finish);
      connection.once("end", ended);
      start(finish);
    });

  try {
    await step((done) => connection.connect(done));
    await step((done) => connection.login({ user, pass: password } as never, done));
  } catch (error) {
    connection.close();
    throw error;
  }

  return {
    async send(mail: Mail): Promise<SendResult> {
      const message = await new MailComposer({
        from: mail.from,
        to: mail.to,
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
        messageId: `<${mail.id}@coverage-iq-wallet>`,
        headers: { "Auto-Submitted": "auto-generated" },
      })
        .compile()
        .build();

      // The body is only read once the server is ready to take the message.
      let hasStarted = false;
      const body = Readable.from(
        (function* () {
          hasStarted = true;
          yield message;
        })(),
      );
      try {
        await step((done) =>
          connection.send({ from: mail.from.address, to: [mail.to.address] }, body, done),
        );
        return { outcome: "sent" };
      } catch (error) {
        const { message: text, responseCode } = error as Error & { responseCode?: number };
        const isRefused = !hasStarted || (responseCode ?? 0) >= 400;
        return { outcome: isRefused ? "refused" : "unknown", error: text };
      }
    },
    /** Makes the connection ready for the next email after a refusal. */
    reset: () => step((done) => connection.reset(done)),
    close: () => connection.quit(),
  };
}
