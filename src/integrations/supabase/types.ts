export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1";
  };
  public: {
    Tables: {
      activities: {
        Row: {
          created_at: string;
          friend_name: string | null;
          friend_phone: string | null;
          id: string;
          kind: string;
          owner_id: string;
          person_id: string | null;
          place: string | null;
          starts_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          friend_name?: string | null;
          friend_phone?: string | null;
          id?: string;
          kind: string;
          owner_id: string;
          person_id?: string | null;
          place?: string | null;
          starts_at: string;
        };
        Update: {
          created_at?: string;
          friend_name?: string | null;
          friend_phone?: string | null;
          id?: string;
          kind?: string;
          owner_id?: string;
          person_id?: string | null;
          place?: string | null;
          starts_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "activities_person_id_fkey";
            columns: ["person_id"];
            isOneToOne: false;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
        ];
      };
      app_logs: {
        Row: {
          app_version: string | null;
          created_at: string;
          extra: Json | null;
          id: string;
          level: string;
          message: string;
          route: string | null;
          screen_size: string | null;
          stack: string | null;
          status: string;
          user_agent: string | null;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          app_version?: string | null;
          created_at?: string;
          extra?: Json | null;
          id?: string;
          level: string;
          message: string;
          route?: string | null;
          screen_size?: string | null;
          stack?: string | null;
          status?: string;
          user_agent?: string | null;
          user_id?: string | null;
        };
        Update: {
          app_version?: string | null;
          created_at?: string;
          extra?: Json | null;
          id?: string;
          level?: string;
          message?: string;
          route?: string | null;
          screen_size?: string | null;
          stack?: string | null;
          status?: string;
          user_agent?: string | null;
          user_id?: string | null;
        };
        Relationships: [];
      };
      appointments: {
        Row: {
          created_at: string;
          created_by: string | null;
          doctor: string;
          id: string;
          notes: string | null;
          owner_id: string;
          person_id: string | null;
          place: string | null;
          questions: string[];
          specialty: string | null;
          starts_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          doctor: string;
          id?: string;
          notes?: string | null;
          owner_id: string;
          person_id?: string | null;
          place?: string | null;
          questions?: string[];
          specialty?: string | null;
          starts_at: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          doctor?: string;
          id?: string;
          notes?: string | null;
          owner_id?: string;
          person_id?: string | null;
          place?: string | null;
          questions?: string[];
          specialty?: string | null;
          starts_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "appointments_person_id_fkey";
            columns: ["person_id"];
            isOneToOne: false;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
        ];
      };
      care_links: {
        Row: {
          can_appointments: boolean;
          can_meds: boolean;
          can_symptoms: boolean;
          can_vitals: boolean;
          created_at: string;
          id: string;
          invite_code: string | null;
          member_id: string | null;
          name: string;
          owner_id: string;
          relation: string | null;
          role: string;
        };
        ComputedFields: never;
        Insert: {
          can_appointments?: boolean;
          can_meds?: boolean;
          can_symptoms?: boolean;
          can_vitals?: boolean;
          created_at?: string;
          id?: string;
          invite_code?: string | null;
          member_id?: string | null;
          name: string;
          owner_id: string;
          relation?: string | null;
          role?: string;
        };
        Update: {
          can_appointments?: boolean;
          can_meds?: boolean;
          can_symptoms?: boolean;
          can_vitals?: boolean;
          created_at?: string;
          id?: string;
          invite_code?: string | null;
          member_id?: string | null;
          name?: string;
          owner_id?: string;
          relation?: string | null;
          role?: string;
        };
        Relationships: [];
      };
      dose_logs: {
        Row: {
          id: string;
          medication_id: string;
          owner_id: string;
          recorded_at: string;
          recorded_by: string | null;
          scheduled_for: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          medication_id: string;
          owner_id: string;
          recorded_at?: string;
          recorded_by?: string | null;
          scheduled_for: string;
          status: string;
        };
        Update: {
          id?: string;
          medication_id?: string;
          owner_id?: string;
          recorded_at?: string;
          recorded_by?: string | null;
          scheduled_for?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "dose_logs_medication_id_fkey";
            columns: ["medication_id"];
            isOneToOne: false;
            referencedRelation: "medications";
            referencedColumns: ["id"];
          },
        ];
      };
      emergency_contacts: {
        Row: {
          created_at: string;
          id: string;
          name: string;
          owner_id: string;
          phone: string;
          priority: number;
          relation: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
          owner_id: string;
          phone: string;
          priority?: number;
          relation?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
          owner_id?: string;
          phone?: string;
          priority?: number;
          relation?: string | null;
        };
        Relationships: [];
      };
      health_profiles: {
        Row: {
          address: string | null;
          allergies: string[];
          blood_type: string | null;
          conditions: string[];
          emergency_notes: string | null;
          health_plan: string | null;
          health_plan_number: string | null;
          owner_id: string;
          phone: string | null;
          rh: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          address?: string | null;
          allergies?: string[];
          blood_type?: string | null;
          conditions?: string[];
          emergency_notes?: string | null;
          health_plan?: string | null;
          health_plan_number?: string | null;
          owner_id: string;
          phone?: string | null;
          rh?: string | null;
          updated_at?: string;
        };
        Update: {
          address?: string | null;
          allergies?: string[];
          blood_type?: string | null;
          conditions?: string[];
          emergency_notes?: string | null;
          health_plan?: string | null;
          health_plan_number?: string | null;
          owner_id?: string;
          phone?: string | null;
          rh?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      medications: {
        Row: {
          active: boolean;
          created_at: string;
          created_by: string | null;
          doctor: string | null;
          dosage: string;
          end_date: string | null;
          frequency: NonNullable<Json>;
          id: string;
          is_example: boolean;
          name: string;
          owner_id: string;
          person_id: string | null;
          photo_url: string | null;
          pills: number;
          purpose: string | null;
          start_date: string;
          stock: number | null;
          times: string[];
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          created_at?: string;
          created_by?: string | null;
          doctor?: string | null;
          dosage: string;
          end_date?: string | null;
          frequency?: NonNullable<Json>;
          id?: string;
          is_example?: boolean;
          name: string;
          owner_id: string;
          person_id?: string | null;
          photo_url?: string | null;
          pills?: number;
          purpose?: string | null;
          start_date?: string;
          stock?: number | null;
          times?: string[];
        };
        Update: {
          active?: boolean;
          created_at?: string;
          created_by?: string | null;
          doctor?: string | null;
          dosage?: string;
          end_date?: string | null;
          frequency?: NonNullable<Json>;
          id?: string;
          is_example?: boolean;
          name?: string;
          owner_id?: string;
          person_id?: string | null;
          photo_url?: string | null;
          pills?: number;
          purpose?: string | null;
          start_date?: string;
          stock?: number | null;
          times?: string[];
        };
        Relationships: [
          {
            foreignKeyName: "medications_person_id_fkey";
            columns: ["person_id"];
            isOneToOne: false;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
        ];
      };
      people: {
        Row: {
          allergies: string[];
          birth_date: string | null;
          blood_type: string | null;
          conditions: string[];
          created_at: string;
          height_cm: number | null;
          id: string;
          name: string;
          owner_id: string;
          position: number;
          relation: string | null;
          rh: string | null;
        };
        ComputedFields: never;
        Insert: {
          allergies?: string[];
          birth_date?: string | null;
          blood_type?: string | null;
          conditions?: string[];
          created_at?: string;
          height_cm?: number | null;
          id?: string;
          name: string;
          owner_id: string;
          position?: number;
          relation?: string | null;
          rh?: string | null;
        };
        Update: {
          allergies?: string[];
          birth_date?: string | null;
          blood_type?: string | null;
          conditions?: string[];
          created_at?: string;
          height_cm?: number | null;
          id?: string;
          name?: string;
          owner_id?: string;
          position?: number;
          relation?: string | null;
          rh?: string | null;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          birth_date: string | null;
          consent_at: string | null;
          created_at: string;
          emergency_name: string | null;
          emergency_phone: string | null;
          font_scale: string;
          full_name: string | null;
          high_contrast: boolean;
          id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          birth_date?: string | null;
          consent_at?: string | null;
          created_at?: string;
          emergency_name?: string | null;
          emergency_phone?: string | null;
          font_scale?: string;
          full_name?: string | null;
          high_contrast?: boolean;
          id: string;
          updated_at?: string;
        };
        Update: {
          birth_date?: string | null;
          consent_at?: string | null;
          created_at?: string;
          emergency_name?: string | null;
          emergency_phone?: string | null;
          font_scale?: string;
          full_name?: string | null;
          high_contrast?: boolean;
          id?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      symptom_logs: {
        Row: {
          accuracy_m: number | null;
          body_region: string | null;
          entry_id: string | null;
          factors: string[];
          id: string;
          intensity: number | null;
          latitude: number | null;
          logged_at: string;
          longitude: number | null;
          note: string | null;
          owner_id: string;
          person_id: string | null;
          recorded_by: string | null;
          symptom: string;
        };
        ComputedFields: never;
        Insert: {
          accuracy_m?: number | null;
          body_region?: string | null;
          entry_id?: string | null;
          factors?: string[];
          id?: string;
          intensity?: number | null;
          latitude?: number | null;
          logged_at?: string;
          longitude?: number | null;
          note?: string | null;
          owner_id: string;
          person_id?: string | null;
          recorded_by?: string | null;
          symptom: string;
        };
        Update: {
          accuracy_m?: number | null;
          body_region?: string | null;
          entry_id?: string | null;
          factors?: string[];
          id?: string;
          intensity?: number | null;
          latitude?: number | null;
          logged_at?: string;
          longitude?: number | null;
          note?: string | null;
          owner_id?: string;
          person_id?: string | null;
          recorded_by?: string | null;
          symptom?: string;
        };
        Relationships: [
          {
            foreignKeyName: "symptom_logs_person_id_fkey";
            columns: ["person_id"];
            isOneToOne: false;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
        ];
      };
      user_roles: {
        Row: {
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Update: {
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id?: string;
        };
        Relationships: [];
      };
      vital_signs: {
        Row: {
          aparelho: string | null;
          detalhe: string | null;
          fim: string | null;
          fonte: string | null;
          id: string;
          id_externo: string | null;
          medido_em: string;
          origem: string;
          owner_id: string;
          person_id: string | null;
          recorded_by: string | null;
          tipo: string;
          unidade: string;
          valor: number;
          valor2: number | null;
        };
        ComputedFields: never;
        Insert: {
          aparelho?: string | null;
          detalhe?: string | null;
          fim?: string | null;
          fonte?: string | null;
          id?: string;
          id_externo?: string | null;
          medido_em?: string;
          origem?: string;
          owner_id: string;
          person_id?: string | null;
          recorded_by?: string | null;
          tipo: string;
          unidade: string;
          valor: number;
          valor2?: number | null;
        };
        Update: {
          aparelho?: string | null;
          detalhe?: string | null;
          fim?: string | null;
          fonte?: string | null;
          id?: string;
          id_externo?: string | null;
          medido_em?: string;
          origem?: string;
          owner_id?: string;
          person_id?: string | null;
          recorded_by?: string | null;
          tipo?: string;
          unidade?: string;
          valor?: number;
          valor2?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "vital_signs_person_id_fkey";
            columns: ["person_id"];
            isOneToOne: false;
            referencedRelation: "people";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      can_access: { Args: { _area?: string; _owner: string }; Returns: boolean };
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"];
          _user_id: string;
        };
        Returns: boolean;
      };
      purge_old_logs: { Args: Record<PropertyKey, never>; Returns: number };
      widget_feed: { Args: { _k: string; _owner: string }; Returns: Json };
      widget_key: { Args: Record<PropertyKey, never>; Returns: string };
      widget_key_drop: { Args: { _k: string }; Returns: undefined };
    };
    Enums: {
      app_role: "admin" | "user";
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
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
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
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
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
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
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
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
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
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "user"],
    },
  },
} as const;
