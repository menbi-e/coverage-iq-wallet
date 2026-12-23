export type Role = "client" | "admin";

export type TopupStatus = "pending" | "processing" | "paid" | "failed" | "cancelled";

export type TransactionType =
  | "topup"
  | "hold"
  | "release"
  | "deduct"
  | "refund"
  | "expire"
  | "adjust_add"
  | "adjust_remove"
  | "cash_refund"
  | "cash_refund_returned"
  | "referral_add"
  | "referral_remove";

export type PublicationTier = "tier_1" | "business" | "digital";

export type StoryStatus =
  | "draft"
  | "requested"
  | "pitching"
  | "secured"
  | "live"
  | "cancelled";

export type IncludedItem = "press_release" | "bio";

export type StoryEndedBy = "client" | "agency" | "outlet";

export type NotificationKind =
  | "requested"
  | "pitching"
  | "secured"
  | "live"
  | "cancelled_by_client"
  | "cancelled_by_agency"
  | "not_published"
  | "refund_handled"
  | "logged_hold"
  | "logged_live"
  | "story_refunded"
  | "credit_added"
  | "credit_removed"
  | "refund_declined"
  | "refund_paid"
  | "refund_failed"
  | "nudge"
  | "referral_reward"
  | "referral_removed";

export type NudgeKind = "tier_close" | "low_balance" | "credit_expiring" | "offer_ending";

export type RewardTier = "silver" | "gold" | "platinum";

/** "handled" is only for requests answered before approving was possible. */
export type RefundRequestStatus = "open" | "approved" | "declined" | "handled";

export type AuditAction =
  | "story_logged"
  | "story_moved"
  | "story_closed"
  | "story_refunded"
  | "credit_added"
  | "credit_removed"
  | "refund_approved"
  | "refund_declined"
  | "cash_refund_paid"
  | "cash_refund_failed"
  | "publication_added"
  | "publication_changed"
  | "rules_changed"
  | "promo_added"
  | "promo_changed"
  | "nudge_changed"
  | "story_results"
  | "referral_rewarded"
  | "referral_removed";

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

type PublicationRow = {
  id: string;
  name: string;
  tier: PublicationTier;
  price_fils: number;
  turnaround_days: number;
  audience: string;
  sectors: string[];
  markets: string[];
  languages: string[];
  is_active: boolean;
  created_at: string;
};

type StoryRow = {
  id: string;
  company_id: string;
  created_by: string;
  publication_id: string;
  title: string;
  description: string;
  files_url: string | null;
  included_item: IncludedItem | null;
  status: StoryStatus;
  // Empty while the story is a draft.
  publication_name: string | null;
  publication_tier: PublicationTier | null;
  turnaround_days: number | null;
  price_fils: number | null;
  discount_bps: number | null;
  discount_fils: number | null;
  discount_reason: "volume" | "promo" | null;
  charge_fils: number | null;
  hold_id: string | null;
  live_url: string | null;
  ended_by: StoryEndedBy | null;
  end_reason: string | null;
  next_choice: "another_outlet" | "keep_credit" | "refund" | null;
  replaces_story_id: string | null;
  created_at: string;
  requested_at: string | null;
  pitching_at: string | null;
  secured_at: string | null;
  live_at: string | null;
  cancelled_at: string | null;
  refunded_fils: number;
  price_reason: string | null;
  logged_by_agency: boolean;
  promo_code: string | null;
  promo_id: string | null;
  free_feature_tier: RewardTier | null;
  reach_estimate: number | null;
  reach_source: string | null;
  screenshot_path: string | null;
};

/** One line per tier. `available` is 0 while the tier isn't reached. */
type RewardRow = {
  tier: RewardTier;
  from_fils: number;
  progress_fils: number;
  is_reached: boolean;
  feature: "digital" | "business";
  max_price_fils: number;
  given: number;
  used: number;
  available: number;
  has_priority: boolean;
};

type PromoRow = {
  id: string;
  code: string;
  percent_bps: number;
  starts_at: string;
  ends_at: string;
  max_uses: number;
  max_uses_per_client: number;
  is_active: boolean;
  is_offer: boolean;
  title: string;
  created_at: string;
};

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
  free_digital_max_fils: number;
  free_business_max_fils: number;
  offer_ending_hours: number;
  referral_reward_fils: number;
  referral_min_topup_fils: number;
  referral_max_per_year: number;
  version: number;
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

type CashRefundRow = {
  id: string;
  company_id: string;
  request_id: string;
  topup_id: string;
  hold_id: string;
  paid_fils: number;
  vat_fils: number;
  total_fils: number;
  bonus_removed_fils: number;
  status: "processing" | "paid" | "failed";
  stripe_payment_intent_id: string;
  stripe_refund_id: string | null;
  created_by: string;
  created_at: string;
  settled_at: string | null;
};

/** Matches supabase/migrations. Update it when the database changes. */
export type Database = {
  public: {
    Tables: {
      companies: {
        Row: { id: string; name: string; created_at: string; invite_code: string };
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
          email_story_updates: boolean;
          email_reminders: boolean;
          email_offers: boolean;
          guide_on: boolean;
          language: "en" | "ar" | null;
        };
        Insert: never;
        Update: {
          full_name?: string;
          email_story_updates?: boolean;
          email_reminders?: boolean;
          email_offers?: boolean;
          guide_on?: boolean;
          language?: "en" | "ar";
        };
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
      referrals: {
        Row: {
          id: string;
          referrer_company_id: string;
          new_company_id: string;
          status: "waiting" | "rewarded" | "not_counted";
          not_counted_reason: "known_client" | "small_topup" | "switched_off" | "inviter_gone" | null;
          topup_id: string | null;
          reward_fils: number | null;
          referrer_rewarded: boolean;
          created_at: string;
          decided_at: string | null;
          removed_at: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "referrals_referrer_company_id_fkey";
            columns: ["referrer_company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      settings: {
        Row: SettingsRow;
        Insert: never;
        Update: never;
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
          // One of these two is always empty.
          topup_id: string | null;
          adjustment_id: string | null;
          kind: "paid" | "bonus";
          is_referral: boolean;
          original_fils: number;
          available_fils: number;
          held_fils: number;
          expires_at: string;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "credit_parts_topup_id_fkey";
            columns: ["topup_id"];
            isOneToOne: false;
            referencedRelation: "topups";
            referencedColumns: ["id"];
          },
        ];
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
          adjustment_id: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "transactions_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      promo_codes: { Row: PromoRow; Insert: never; Update: never; Relationships: [] };
      nudge_messages: {
        Row: { kind: NudgeKind; is_on: boolean; title: string; body: string; version: number };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      publications: {
        Row: PublicationRow;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      stories: {
        Row: StoryRow;
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "stories_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stories_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "publications";
            referencedColumns: ["id"];
          },
        ];
      };
      refund_requests: {
        Row: {
          id: string;
          company_id: string;
          story_id: string;
          paid_fils: number;
          status: RefundRequestStatus;
          note: string | null;
          handled_by: string | null;
          handled_at: string | null;
          created_by: string;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "refund_requests_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "refund_requests_story_id_fkey";
            columns: ["story_id"];
            isOneToOne: true;
            referencedRelation: "stories";
            referencedColumns: ["id"];
          },
        ];
      };
      cash_refunds: {
        Row: CashRefundRow;
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "cash_refunds_request_id_fkey";
            columns: ["request_id"];
            isOneToOne: false;
            referencedRelation: "refund_requests";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cash_refunds_topup_id_fkey";
            columns: ["topup_id"];
            isOneToOne: false;
            referencedRelation: "topups";
            referencedColumns: ["id"];
          },
        ];
      };
      audit_log: {
        Row: {
          id: number;
          actor_id: string | null;
          actor_name: string;
          action: AuditAction;
          company_id: string | null;
          subject: string | null;
          before: Record<string, Json> | null;
          after: Record<string, Json> | null;
          reason: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "audit_log_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "companies";
            referencedColumns: ["id"];
          },
        ];
      };
      notifications: {
        Row: {
          id: number;
          company_id: string;
          story_id: string | null;
          kind: NotificationKind;
          amount_fils: number | null;
          created_at: string;
          read_at: string | null;
          nudge_kind: NudgeKind | null;
          nudge_key: string | null;
        };
        Insert: never;
        Update: { read_at?: string };
        Relationships: [
          {
            foreignKeyName: "notifications_story_id_fkey";
            columns: ["story_id"];
            isOneToOne: false;
            referencedRelation: "stories";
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
          company_id: string;
          full_name: string;
          email: string;
          company_name: string;
          created_at: string;
          total_count: number;
          ready_fils: number;
          held_fils: number;
          is_low: boolean;
          tier: RewardTier | null;
        }[];
      };
      admin_overview: {
        Args: Record<never, never>;
        Returns: Record<
          | "loaded_paid_fils"
          | "loaded_bonus_fils"
          | "added_fils"
          | "removed_fils"
          | "used_paid_fils"
          | "used_bonus_fils"
          | "held_fils"
          | "owed_paid_fils"
          | "owed_bonus_fils"
          | "expired_fils"
          | "cash_paid_fils"
          | "cash_bonus_fils"
          | "discounts_fils"
          | "referral_fils"
          | "referral_removed_fils",
          number
        >[];
      };
      clients_running_low: {
        Args: Record<never, never>;
        Returns: {
          company_id: string;
          company_name: string;
          ready_fils: number;
          total_count: number;
        }[];
      };
      client_story_terms: {
        Args: { p_company_id: string };
        Returns: { discount_bps: number; press_releases_left: number; bios_left: number }[];
      };
      refund_request_lines: {
        Args: { p_request_id: string };
        Returns: {
          receipt_number: number;
          paid_fils: number;
          vat_fils: number;
          bonus_fils: number;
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
      my_story_terms: {
        Args: Record<never, never>;
        Returns: { discount_bps: number; press_releases_left: number; bios_left: number }[];
      };
      client_rewards: { Args: { p_company_id: string }; Returns: RewardRow[] };
      my_offers: {
        Args: Record<never, never>;
        Returns: { code: string; title: string; percent_bps: number; ends_at: string }[];
      };
      check_promo: {
        Args: { p_code: string };
        Returns: { code: string; percent_bps: number | null; problem: string | null }[];
      };
      promo_uses: {
        Args: Record<never, never>;
        Returns: { promo_id: string; uses: number; discounts_fils: number }[];
      };
      my_refund_preview: {
        Args: { p_story_id: string };
        Returns: { paid_fils: number; vat_fils: number; bonus_fils: number }[];
      };
      my_invites: {
        Args: Record<never, never>;
        Returns: {
          invite_code: string;
          joined: number;
          rewards_this_year: number;
          own_invite: "waiting" | "rewarded" | "not_counted" | null;
        }[];
      };
      my_next_discounts: { Args: Record<never, never>; Returns: number[] };
      my_badges: {
        Args: Record<never, never>;
        Returns: {
          live_stories: number;
          publication_tiers: PublicationTier[];
          streak: number;
          best_streak: number;
        }[];
      };
      statement_data: { Args: { p_company_id: string; p_month: string }; Returns: Json };
      refund_invite_credit: { Args: { p_story_id: string }; Returns: number };
      my_nudges: {
        Args: Record<never, never>;
        Returns: { kind: NudgeKind; key: string; title: string; body: string }[];
      };
      email_health: {
        Args: Record<never, never>;
        Returns: { waiting: number; not_sent: number; connection_error: string | null }[];
      };
      admin_giveaways: {
        Args: Record<never, never>;
        Returns: {
          volume_discounts_fils: number;
          promo_discounts_fils: number;
          free_features: number;
          free_features_fils: number;
        }[];
      };
      search_stories: {
        Args: {
          search?: string;
          story_status?: StoryStatus;
          story_tier?: PublicationTier;
          page_size?: number;
          page_number?: number;
        };
        Returns: {
          id: string;
          company_name: string;
          title: string;
          publication_name: string;
          status: StoryStatus;
          ended_by: StoryEndedBy | null;
          charge_fils: number;
          requested_at: string;
          is_priority: boolean;
          total_count: number;
        }[];
      };
      stories_needing_action: {
        Args: Record<never, never>;
        Returns: {
          story_id: string;
          company_name: string;
          title: string;
          publication_name: string;
          action: "new" | "late" | "refund";
          since: string;
          is_priority: boolean;
        }[];
      };
      // Server only, below. The database refuses these for logged-in users.
      request_story: {
        Args: {
          p_user_id: string;
          p_story_id: string;
          p_publication_id: string;
          p_title: string;
          p_description: string;
          p_files_url: string | null;
          p_included_item: IncludedItem | null;
          p_replaces_story_id: string | null;
          p_expected_charge_fils: number;
          p_promo_code: string | null;
          p_use_free_feature: boolean;
        };
        Returns: StoryRow;
      };
      request_plan: { Args: { p_user_id: string; p_budget_fils: number; p_stories: Json }; Returns: number };
      delete_draft: {
        Args: { p_user_id: string; p_story_id: string };
        Returns: undefined;
      };
      cancel_story: {
        Args: { p_user_id: string; p_story_id: string };
        Returns: undefined;
      };
      choose_after_not_published: {
        Args: { p_user_id: string; p_story_id: string; p_choice: string };
        Returns: undefined;
      };
      advance_story: {
        Args: { p_admin_id: string; p_story_id: string; p_to: string; p_live_url: string | null };
        Returns: undefined;
      };
      close_story: {
        Args: { p_admin_id: string; p_story_id: string; p_ended_by: string; p_reason: string };
        Returns: undefined;
      };
      refund_story: {
        Args: {
          p_admin_id: string;
          p_refund_id: string;
          p_story_id: string;
          p_amount_fils: number;
          p_expected_left_fils: number;
          p_reason: string;
        };
        Returns: undefined;
      };
      adjust_credit: {
        Args: {
          p_admin_id: string;
          p_adjustment_id: string;
          p_company_id: string;
          p_direction: string;
          p_amount_fils: number;
          p_expected_ready_fils: number;
          p_reason: string;
        };
        Returns: undefined;
      };
      log_story: {
        Args: {
          p_admin_id: string;
          p_story_id: string;
          p_company_id: string;
          p_publication_id: string;
          p_title: string;
          p_description: string;
          p_included_item: IncludedItem | null;
          p_price_fils: number;
          p_price_reason: string | null;
          p_status: string;
          p_live_url: string | null;
          p_expected_charge_fils: number;
        };
        Returns: string;
      };
      approve_refund: {
        Args: {
          p_admin_id: string;
          p_request_id: string;
          p_note: string;
          p_expected_total_fils: number;
        };
        Returns: CashRefundRow[];
      };
      decline_refund: {
        Args: { p_admin_id: string; p_request_id: string; p_note: string };
        Returns: undefined;
      };
      settle_cash_refund: {
        Args: { p_cash_refund_id: string; p_stripe_refund_id: string | null; p_status: string };
        Returns: boolean;
      };
      save_publication: {
        Args: {
          p_admin_id: string;
          p_publication_id: string;
          p_name: string;
          p_tier: string;
          p_price_fils: number;
          p_turnaround_days: number;
          p_audience: string;
          p_sectors: string[];
          p_markets: string[];
          p_languages: string[];
          p_is_active: boolean;
          p_reason: string | null;
        };
        Returns: undefined;
      };
      update_rules: {
        Args: {
          p_admin_id: string;
          p_version: number;
          p_changes: Record<string, number>;
          p_reason: string;
        };
        Returns: undefined;
      };
      save_promo: {
        Args: {
          p_admin_id: string;
          p_promo_id: string;
          p_code: string;
          p_title: string;
          p_percent_bps: number;
          p_starts_at: string;
          p_ends_at: string;
          p_max_uses: number;
          p_max_uses_per_client: number;
          p_is_active: boolean;
          p_is_offer: boolean;
          p_reason: string | null;
        };
        Returns: undefined;
      };
      save_nudge: {
        Args: {
          p_admin_id: string;
          p_kind: string;
          p_version: number;
          p_is_on: boolean;
          p_title: string;
          p_body: string;
          p_reason: string;
        };
        Returns: undefined;
      };
      invite_offer: {
        Args: { p_code: string };
        Returns: { reward_fils: number; min_topup_fils: number }[];
      };
      save_story_results: {
        Args: {
          p_admin_id: string;
          p_story_id: string;
          p_reach: number | null;
          p_source: string | null;
          p_screenshot_path: string | null;
          p_remove_screenshot: boolean;
        };
        Returns: string | null;
      };
      count_try: { Args: { p_key: string; p_max: number; p_seconds: number }; Returns: boolean };
      run_nudges: { Args: Record<never, never>; Returns: undefined };
      emails_due: { Args: Record<never, never>; Returns: boolean };
      claim_email: { Args: Record<never, never>; Returns: Json };
      email_language: { Args: { p_email_id: number }; Returns: string | null };
      finish_email: {
        Args: { p_email_id: number; p_outcome: string; p_error: string | null };
        Returns: undefined;
      };
      set_email_connection: { Args: { p_error: string | null }; Returns: undefined };
      expire_credit: { Args: Record<never, never>; Returns: undefined };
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
