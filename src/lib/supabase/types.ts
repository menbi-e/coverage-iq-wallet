export type Role = "client" | "admin";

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
        }[];
      };
    };
  };
};
