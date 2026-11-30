export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      app_limits: {
        Row: {
          apps: NonNullable<Json>;
          counting: string;
          created_at: string;
          enabled: boolean;
          id: string;
          repeat_every: number | null;
          steps: NonNullable<Json>;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          apps: NonNullable<Json>;
          counting?: string;
          created_at?: string;
          enabled?: boolean;
          id?: string;
          repeat_every?: number | null;
          steps: NonNullable<Json>;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          apps?: NonNullable<Json>;
          counting?: string;
          created_at?: string;
          enabled?: boolean;
          id?: string;
          repeat_every?: number | null;
          steps?: NonNullable<Json>;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      birthdays: {
        Row: {
          created_at: string;
          day: number;
          id: string;
          month: number;
          name: string;
          updated_at: string;
          user_id: string;
          year: number | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          day: number;
          id?: string;
          month: number;
          name: string;
          updated_at?: string;
          user_id?: string;
          year?: number | null;
        };
        Update: {
          created_at?: string;
          day?: number;
          id?: string;
          month?: number;
          name?: string;
          updated_at?: string;
          user_id?: string;
          year?: number | null;
        };
        Relationships: [];
      };
      blocked_apps: {
        Row: {
          created_at: string;
          id: string;
          label: string;
          package: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          label?: string;
          package: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          label?: string;
          package?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      briefing_settings: {
        Row: {
          key_created_at: string | null;
          prompt: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          key_created_at?: string | null;
          prompt?: string;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          key_created_at?: string | null;
          prompt?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      briefings: {
        Row: {
          content: string;
          created_at: string;
          error: string | null;
          id: string;
          prompt: string | null;
          read_at: string | null;
          status: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          content?: string;
          created_at?: string;
          error?: string | null;
          id?: string;
          prompt?: string | null;
          read_at?: string | null;
          status?: string;
          user_id?: string;
        };
        Update: {
          content?: string;
          created_at?: string;
          error?: string | null;
          id?: string;
          prompt?: string | null;
          read_at?: string | null;
          status?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      day_notes: {
        Row: {
          day: string;
          focus: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          day: string;
          focus?: string;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          day?: string;
          focus?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      media_titles: {
        Row: {
          color: string | null;
          created_at: string;
          id: string;
          kind: string;
          last_watched_at: string | null;
          poster_url: string | null;
          sources: NonNullable<Json>;
          summary: string | null;
          title: string;
          tvmaze_id: number | null;
          updated_at: string;
          user_id: string;
          watched: boolean;
          watched_episodes: string[];
          year: number | null;
        };
        ComputedFields: never;
        Insert: {
          color?: string | null;
          created_at?: string;
          id?: string;
          kind: string;
          last_watched_at?: string | null;
          poster_url?: string | null;
          sources?: NonNullable<Json>;
          summary?: string | null;
          title: string;
          tvmaze_id?: number | null;
          updated_at?: string;
          user_id?: string;
          watched?: boolean;
          watched_episodes?: string[];
          year?: number | null;
        };
        Update: {
          color?: string | null;
          created_at?: string;
          id?: string;
          kind?: string;
          last_watched_at?: string | null;
          poster_url?: string | null;
          sources?: NonNullable<Json>;
          summary?: string | null;
          title?: string;
          tvmaze_id?: number | null;
          updated_at?: string;
          user_id?: string;
          watched?: boolean;
          watched_episodes?: string[];
          year?: number | null;
        };
        Relationships: [];
      };
      mind_items: {
        Row: {
          body: string;
          created_at: string;
          id: string;
          kind: string;
          number: number | null;
          source: string;
          title: string;
          updated_at: string;
          url: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          body?: string;
          created_at?: string;
          id?: string;
          kind: string;
          number?: number | null;
          source?: string;
          title?: string;
          updated_at?: string;
          url?: string | null;
          user_id?: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          id?: string;
          kind?: string;
          number?: number | null;
          source?: string;
          title?: string;
          updated_at?: string;
          url?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      note_categories: {
        Row: {
          color: string;
          created_at: string;
          id: string;
          name: string;
          position: number;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          color?: string;
          created_at?: string;
          id?: string;
          name: string;
          position?: number;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          color?: string;
          created_at?: string;
          id?: string;
          name?: string;
          position?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      notes: {
        Row: {
          body: string;
          category_id: string | null;
          created_at: string;
          deleted_at: string | null;
          entries: Json | null;
          id: string;
          pinned: boolean;
          position: number;
          template: string | null;
          title: string | null;
          updated_at: string;
          user_id: string;
          vault: boolean;
        };
        ComputedFields: never;
        Insert: {
          body?: string;
          category_id?: string | null;
          created_at?: string;
          deleted_at?: string | null;
          entries?: Json | null;
          id?: string;
          pinned?: boolean;
          position?: number;
          template?: string | null;
          title?: string | null;
          updated_at?: string;
          user_id?: string;
          vault?: boolean;
        };
        Update: {
          body?: string;
          category_id?: string | null;
          created_at?: string;
          deleted_at?: string | null;
          entries?: Json | null;
          id?: string;
          pinned?: boolean;
          position?: number;
          template?: string | null;
          title?: string | null;
          updated_at?: string;
          user_id?: string;
          vault?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "notes_category_fk";
            columns: ["category_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "note_categories";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      plan_blocks: {
        Row: {
          all_day: boolean;
          color: string;
          created_at: string;
          day: string;
          done: boolean;
          end_min: number;
          icon: string | null;
          id: string;
          location: string | null;
          notes: string | null;
          start_min: number;
          title: string;
          todo_id: string | null;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          all_day?: boolean;
          color?: string;
          created_at?: string;
          day: string;
          done?: boolean;
          end_min: number;
          icon?: string | null;
          id?: string;
          location?: string | null;
          notes?: string | null;
          start_min: number;
          title: string;
          todo_id?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          all_day?: boolean;
          color?: string;
          created_at?: string;
          day?: string;
          done?: boolean;
          end_min?: number;
          icon?: string | null;
          id?: string;
          location?: string | null;
          notes?: string | null;
          start_min?: number;
          title?: string;
          todo_id?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "plan_blocks_todo_fk";
            columns: ["todo_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "todos";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      section_blocks: {
        Row: {
          action: string;
          created_at: string;
          enabled: boolean;
          id: string;
          label: string;
          markers: NonNullable<Json>;
          name: string;
          package: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          action?: string;
          created_at?: string;
          enabled?: boolean;
          id?: string;
          label?: string;
          markers: NonNullable<Json>;
          name: string;
          package: string;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          action?: string;
          created_at?: string;
          enabled?: boolean;
          id?: string;
          label?: string;
          markers?: NonNullable<Json>;
          name?: string;
          package?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      shopping_history: {
        Row: {
          last_used_at: string;
          name: string;
          name_key: string;
          use_count: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          last_used_at?: string;
          name: string;
          name_key: string;
          use_count?: number;
          user_id?: string;
        };
        Update: {
          last_used_at?: string;
          name?: string;
          name_key?: string;
          use_count?: number;
          user_id?: string;
        };
        Relationships: [];
      };
      shopping_items: {
        Row: {
          checked: boolean;
          checked_at: string | null;
          created_at: string;
          id: string;
          name: string;
          note: string | null;
          position: number;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          checked?: boolean;
          checked_at?: string | null;
          created_at?: string;
          id?: string;
          name: string;
          note?: string | null;
          position?: number;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          checked?: boolean;
          checked_at?: string | null;
          created_at?: string;
          id?: string;
          name?: string;
          note?: string | null;
          position?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      todos: {
        Row: {
          created_at: string;
          done: boolean;
          done_at: string | null;
          due_date: string | null;
          id: string;
          notes: string | null;
          position: number;
          starred: boolean;
          title: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          done?: boolean;
          done_at?: string | null;
          due_date?: string | null;
          id?: string;
          notes?: string | null;
          position?: number;
          starred?: boolean;
          title: string;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          done?: boolean;
          done_at?: string | null;
          due_date?: string | null;
          id?: string;
          notes?: string | null;
          position?: number;
          starred?: boolean;
          title?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      user_settings: {
        Row: {
          location: Json | null;
          preferences: NonNullable<Json>;
          sleep_schedule: NonNullable<Json>;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          location?: Json | null;
          preferences?: NonNullable<Json>;
          sleep_schedule?: NonNullable<Json>;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          location?: Json | null;
          preferences?: NonNullable<Json>;
          sleep_schedule?: NonNullable<Json>;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      work_sessions: {
        Row: {
          break_minutes: number;
          created_at: string;
          ended_at: string | null;
          id: string;
          started_at: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          break_minutes?: number;
          created_at?: string;
          ended_at?: string | null;
          id?: string;
          started_at: string;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          break_minutes?: number;
          created_at?: string;
          ended_at?: string | null;
          id?: string;
          started_at?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      work_weeks: {
        Row: {
          created_at: string;
          id: string;
          target_minutes: number;
          updated_at: string;
          user_id: string;
          week: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          target_minutes: number;
          updated_at?: string;
          user_id?: string;
          week: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          target_minutes?: number;
          updated_at?: string;
          user_id?: string;
          week?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      briefing_new_key: { Args: Record<PropertyKey, never>; Returns: string };
      briefing_post: { Args: { content?: string; failed?: string; key?: string; prompt?: string }; Returns: string };
      briefing_prompt: { Args: { key?: string }; Returns: string };
      hook_before_user_created: { Args: { event: Json }; Returns: Json };
      keepalive: { Args: Record<PropertyKey, never>; Returns: boolean };
      move_note_to_vault: { Args: { new_position?: number; note_id: string }; Returns: boolean };
      vault_set_pin: { Args: { current_pin?: string; new_pin: string }; Returns: Json };
      vault_status: { Args: Record<PropertyKey, never>; Returns: Json };
      vault_unlock: { Args: { pin: string }; Returns: Json };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    keyof (DefaultSchema["Tables"] & DefaultSchema["Views"]) | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
