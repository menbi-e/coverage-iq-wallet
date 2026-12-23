export type Role = "client" | "admin";

export type TopupStatus = "pending" | "processing" | "paid" | "failed" | "cancelled";

export type TransactionType =
  | "topup"
  | "hold"
  | "release"
  | "deduct"
  | "refund"
  | "expire";

/** All `_fils` values are whole fils: 1 AED = 100 fils. `_bps`: 1% = 100. */
type SettingsRow = {
  id: boolean;
  package_amounts_fils: number[];
  first_topup_min_fils: number;
  topup_min_fils: number;
  topup_max_fils: number;
  bonus_1_from_fils: number;
  bonus_1_bps: number;
  bonus_2_from_fils: number;
  bonus_2_bps: number;
  vat_bps: number;
  included_every_fils: number;
  included_press_releases: number;
  included_bios: number;
  credit_valid_months: number;
  expiry_warning_days: number;
  returned_credit_days: number;
  low_balance_fils: number;
  volume_discount_bps: number;
  volume_discount_from_placement: number;
  volume_discount_window_days: number;
  max_discount_bps: number;
  silver_from_fils: number;
  silver_free_digital_features: number;
  gold_from_fils: number;
  gold_free_digital_features: number;
  platinum_from_fils: number;
  platinum_free_business_features: number;
  tier_nudge_fils: number;
};

type TopupRow = {
  id: string;
  company_id: string;
  company_name: string;
  created_by: string;
  status: TopupStatus;
  credit_fils: number;
  bonus_fils: number;
  vat_fils: number;
  total_fils: number;
  press_releases: number;
  bios: number;
  is_test: boolean;
  receipt_number: number | null;
  stripe_session_id: string | null;
  stripe_payment_intent_id: string | null;
  created_at: string;
  paid_at: string | null;
};

/** Matches supabase/migrations. Update it when the database changes. */
export type Database = {
  public: {
    Tables: {
      companies: {
        Row: { id: string; name: string; created_at: string };
        Insert: never;
        Update: { name?: string };
        Relationships: [];
      };
      profiles: {
        Row: {
          id: string;
          company_id: string;
          full_name: string;
          email: string;
          role: Role;
          created_at: string;
        };
        Insert: never;
        Update: { full_name?: string };
        Relationships: [
          {
            foreignKeyName: "profiles_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      settings: {
        Row: SettingsRow;
        Insert: never;
        Update: Partial<Omit<SettingsRow, "id">>;
        Relationships: [];
      };
      topups: {
        Row: TopupRow;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      credit_parts: {
        Row: {
          id: string;
          company_id: string;
          topup_id: string;
          kind: "paid" | "bonus";
          original_fils: number;
          available_fils: number;
          held_fils: number;
          expires_at: string;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      transactions: {
        Row: {
          id: number;
          company_id: string;
          type: TransactionType;
          paid_fils: number;
          bonus_fils: number;
          amount_fils: number;
          ready_after_fils: number;
          held_after_fils: number;
          topup_id: string | null;
          hold_id: string | null;
          description: string | null;
          reason: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
    };
    Views: Record<never, never>;
    Functions: {
      search_clients: {
        Args: { search?: string; page_size?: number; page_number?: number };
        Returns: {
          id: string;
          full_name: string;
          email: string;
          company_name: string;
          created_at: string;
          total_count: number;
          ready_fils: number;
          held_fils: number;
          is_low: boolean;
        }[];
      };
      my_wallet: {
        Args: Record<never, never>;
        Returns: {
          ready_fils: number;
          held_fils: number;
          expiring_fils: number;
          next_expiry: string | null;
          is_first_topup: boolean;
        }[];
      };
      // Server only, below. The database refuses these for logged-in users.
      start_topup: {
        Args: { p_user_id: string; p_credit_fils: number; p_expected_total_fils: number };
        Returns: TopupRow;
      };
      link_topup_checkout: {
        Args: { p_topup_id: string; p_session_id: string };
        Returns: undefined;
      };
      set_topup_status: {
        Args: { p_topup_id: string; p_status: "processing" | "failed" | "cancelled" };
        Returns: undefined;
      };
      add_topup: {
        Args: {
          p_topup_id: string;
          p_session_id: string;
          p_payment_intent_id: string | null;
          p_paid_fils: number | null;
          p_currency: string | null;
        };
        Returns: boolean;
      };
      hold_credit: {
        Args: {
          p_company_id: string;
          p_amount_fils: number;
          p_description: string;
          p_created_by: string;
        };
        Returns: string;
      };
      release_hold: {
        Args: { p_hold_id: string; p_created_by: string };
        Returns: undefined;
      };
      deduct_hold: {
        Args: { p_hold_id: string; p_created_by: string };
        Returns: undefined;
      };
      refund_deduction: {
        Args: { p_hold_id: string; p_reason: string; p_admin_id: string };
        Returns: undefined;
      };
    };
  };
};
