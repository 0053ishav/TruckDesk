export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      compliance_records: {
        Row: {
          amount_paise: number | null
          created_at: string
          currency: string
          id: string
          notes: string | null
          payment_date: string | null
          receipt_storage_key: string | null
          record_status: string
          reference_number: string | null
          task_type: string
          updated_at: string
          vehicle_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_paise?: number | null
          created_at?: string
          currency?: string
          id?: string
          notes?: string | null
          payment_date?: string | null
          receipt_storage_key?: string | null
          record_status?: string
          reference_number?: string | null
          task_type: string
          updated_at?: string
          vehicle_id: string
          workspace_id: string
        }
        Update: {
          amount_paise?: number | null
          created_at?: string
          currency?: string
          id?: string
          notes?: string | null
          payment_date?: string | null
          receipt_storage_key?: string | null
          record_status?: string
          reference_number?: string | null
          task_type?: string
          updated_at?: string
          vehicle_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "compliance_records_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compliance_records_workspace_id_vehicle_id_fkey"
            columns: ["workspace_id", "vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      driver_settlement_payments: {
        Row: {
          amount_paise: number
          created_at: string
          id: string
          source_record_id: string | null
          notes: string | null
          payment_date: string
          reference: string | null
          settlement_id: string
          void_reason: string | null
          voided_at: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_paise: number
          created_at?: string
          id?: string
          source_record_id?: string | null
          notes?: string | null
          payment_date?: string
          reference?: string | null
          settlement_id: string
          void_reason?: string | null
          voided_at?: string | null
          workspace_id: string
        }
        Update: {
          amount_paise?: number
          created_at?: string
          id?: string
          source_record_id?: string | null
          notes?: string | null
          payment_date?: string
          reference?: string | null
          settlement_id?: string
          void_reason?: string | null
          voided_at?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "driver_settlement_payments_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "driver_settlement_payments_workspace_id_settlement_id_fkey"
            columns: ["workspace_id", "settlement_id"]
            isOneToOne: false
            referencedRelation: "driver_settlements"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      driver_settlements: {
        Row: {
          amount_due_paise: number | null
          created_at: string
          driver_id: string
          id: string
          source_record_id: string | null
          notes: string | null
          trip_id: string
          void_reason: string | null
          voided_at: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_due_paise?: number | null
          created_at?: string
          driver_id: string
          id?: string
          source_record_id?: string | null
          notes?: string | null
          trip_id: string
          void_reason?: string | null
          voided_at?: string | null
          workspace_id: string
        }
        Update: {
          amount_due_paise?: number | null
          created_at?: string
          driver_id?: string
          id?: string
          source_record_id?: string | null
          notes?: string | null
          trip_id?: string
          void_reason?: string | null
          voided_at?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "driver_settlements_workspace_id_driver_id_fkey"
            columns: ["workspace_id", "driver_id"]
            isOneToOne: false
            referencedRelation: "drivers"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "driver_settlements_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "driver_settlements_workspace_id_trip_id_fkey"
            columns: ["workspace_id", "trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      drivers: {
        Row: {
          archived_at: string | null
          created_at: string
          id: string
          name: string
          notes: string | null
          phone: string | null
          source_record_id: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          id?: string
          name: string
          notes?: string | null
          phone?: string | null
          source_record_id?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          id?: string
          name?: string
          notes?: string | null
          phone?: string | null
          source_record_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "drivers_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      expenses: {
        Row: {
          amount_paise: number
          category: string
          created_at: string
          expense_date: string
          id: string
          notes: string | null
          receipt_storage_key: string | null
          source_record_id: string | null
          trip_id: string | null
          vehicle_id: string
          void_reason: string | null
          voided_at: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_paise: number
          category: string
          created_at?: string
          expense_date?: string
          id?: string
          notes?: string | null
          receipt_storage_key?: string | null
          source_record_id?: string | null
          trip_id?: string | null
          vehicle_id: string
          void_reason?: string | null
          voided_at?: string | null
          workspace_id: string
        }
        Update: {
          amount_paise?: number
          category?: string
          created_at?: string
          expense_date?: string
          id?: string
          notes?: string | null
          receipt_storage_key?: string | null
          source_record_id?: string | null
          trip_id?: string | null
          vehicle_id?: string
          void_reason?: string | null
          voided_at?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expenses_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_workspace_id_trip_id_vehicle_id_fkey"
            columns: ["workspace_id", "trip_id", "vehicle_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["workspace_id", "id", "vehicle_id"]
          },
          {
            foreignKeyName: "expenses_workspace_id_vehicle_id_fkey"
            columns: ["workspace_id", "vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string | null
          email: string | null
          id: string
          preferred_language: string
          theme_preference: string
          display_currency: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string | null
          email?: string | null
          id: string
          preferred_language?: string
          theme_preference?: string
          display_currency?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          email?: string | null
          id?: string
          preferred_language?: string
          theme_preference?: string
          display_currency?: string
          updated_at?: string
        }
        Relationships: []
      }
      reminders: {
        Row: {
          created_at: string
          date_source: string
          due_date: string
          id: string
          notes: string | null
          status: string
          task_type: string
          updated_at: string
          vehicle_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          date_source?: string
          due_date: string
          id?: string
          notes?: string | null
          status?: string
          task_type: string
          updated_at?: string
          vehicle_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          date_source?: string
          due_date?: string
          id?: string
          notes?: string | null
          status?: string
          task_type?: string
          updated_at?: string
          vehicle_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reminders_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reminders_workspace_id_vehicle_id_fkey"
            columns: ["workspace_id", "vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      service_directory: {
        Row: {
          applicable_state: string | null
          created_at: string
          instructions_en: string | null
          instructions_hi: string | null
          last_verified_at: string | null
          limitations: NonNullable<Json>
          next_review_due: string | null
          official_url: string | null
          prerequisites: NonNullable<Json>
          provider_name: string | null
          reviewed_by: string | null
          slug: string
          source_url: string | null
          task_type: string
          title_en: string
          title_hi: string | null
          updated_at: string
          vehicle_categories: string[]
          verification_status: string
        }
        ComputedFields: never
        Insert: {
          applicable_state?: string | null
          created_at?: string
          instructions_en?: string | null
          instructions_hi?: string | null
          last_verified_at?: string | null
          limitations?: NonNullable<Json>
          next_review_due?: string | null
          official_url?: string | null
          prerequisites?: NonNullable<Json>
          provider_name?: string | null
          reviewed_by?: string | null
          slug: string
          source_url?: string | null
          task_type: string
          title_en: string
          title_hi?: string | null
          updated_at?: string
          vehicle_categories?: string[]
          verification_status?: string
        }
        Update: {
          applicable_state?: string | null
          created_at?: string
          instructions_en?: string | null
          instructions_hi?: string | null
          last_verified_at?: string | null
          limitations?: NonNullable<Json>
          next_review_due?: string | null
          official_url?: string | null
          prerequisites?: NonNullable<Json>
          provider_name?: string | null
          reviewed_by?: string | null
          slug?: string
          source_url?: string | null
          task_type?: string
          title_en?: string
          title_hi?: string | null
          updated_at?: string
          vehicle_categories?: string[]
          verification_status?: string
        }
        Relationships: []
      }
      trip_collections: {
        Row: {
          amount_paise: number
          collection_date: string
          collection_type: string
          created_at: string
          id: string
          notes: string | null
          receipt_storage_key: string | null
          source_record_id: string | null
          reference: string | null
          trip_id: string
          void_reason: string | null
          voided_at: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          amount_paise: number
          collection_date?: string
          collection_type: string
          created_at?: string
          id?: string
          notes?: string | null
          receipt_storage_key?: string | null
          source_record_id?: string | null
          reference?: string | null
          trip_id: string
          void_reason?: string | null
          voided_at?: string | null
          workspace_id: string
        }
        Update: {
          amount_paise?: number
          collection_date?: string
          collection_type?: string
          created_at?: string
          id?: string
          notes?: string | null
          receipt_storage_key?: string | null
          source_record_id?: string | null
          reference?: string | null
          trip_id?: string
          void_reason?: string | null
          voided_at?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_collections_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_collections_workspace_id_trip_id_fkey"
            columns: ["workspace_id", "trip_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      trips: {
        Row: {
          agreed_freight_paise: number
          currency_code: string
          completed_at: string | null
          created_at: string
          destination: string
          driver_id: string | null
          id: string
          notes: string | null
          origin: string
          source_record_id: string | null
          start_date: string
          status: string
          updated_at: string
          vehicle_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          agreed_freight_paise: number
          currency_code?: string
          currency_code?: string
          completed_at?: string | null
          created_at?: string
          destination: string
          driver_id?: string | null
          id?: string
          notes?: string | null
          origin: string
          source_record_id?: string | null
          start_date?: string
          status?: string
          updated_at?: string
          vehicle_id: string
          workspace_id: string
        }
        Update: {
          agreed_freight_paise?: number
          completed_at?: string | null
          created_at?: string
          destination?: string
          driver_id?: string | null
          id?: string
          notes?: string | null
          origin?: string
          source_record_id?: string | null
          start_date?: string
          status?: string
          updated_at?: string
          vehicle_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trips_workspace_id_driver_id_fkey"
            columns: ["workspace_id", "driver_id"]
            isOneToOne: false
            referencedRelation: "drivers"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "trips_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trips_workspace_id_vehicle_id_fkey"
            columns: ["workspace_id", "vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      vehicle_documents: {
        Row: {
          created_at: string
          document_type: string
          expiry_date: string | null
          id: string
          issue_date: string | null
          notes: string | null
          storage_key: string | null
          updated_at: string
          vehicle_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          document_type: string
          expiry_date?: string | null
          id?: string
          issue_date?: string | null
          notes?: string | null
          storage_key?: string | null
          updated_at?: string
          vehicle_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          document_type?: string
          expiry_date?: string | null
          id?: string
          issue_date?: string | null
          notes?: string | null
          storage_key?: string | null
          updated_at?: string
          vehicle_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_documents_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_documents_workspace_id_vehicle_id_fkey"
            columns: ["workspace_id", "vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      vehicle_driver_assignments: {
        Row: {
          assigned_from: string
          assigned_to: string | null
          created_at: string
          driver_id: string
          id: string
          vehicle_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_from?: string
          assigned_to?: string | null
          created_at?: string
          driver_id: string
          id?: string
          vehicle_id: string
          workspace_id: string
        }
        Update: {
          assigned_from?: string
          assigned_to?: string | null
          created_at?: string
          driver_id?: string
          id?: string
          vehicle_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_driver_assignments_workspace_id_driver_id_fkey"
            columns: ["workspace_id", "driver_id"]
            isOneToOne: false
            referencedRelation: "drivers"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "vehicle_driver_assignments_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_driver_assignments_workspace_id_vehicle_id_fkey"
            columns: ["workspace_id", "vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      vehicle_maintenance_events: {
        Row: {
          category: string
          cost_paise: number | null
          created_at: string
          description: string | null
          event_date: string
          id: string
          next_service_date: string | null
          notes: string | null
          odometer_km: number | null
          updated_at: string
          vehicle_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          category: string
          cost_paise?: number | null
          created_at?: string
          description?: string | null
          event_date?: string
          id?: string
          next_service_date?: string | null
          notes?: string | null
          odometer_km?: number | null
          updated_at?: string
          vehicle_id: string
          workspace_id: string
        }
        Update: {
          category?: string
          cost_paise?: number | null
          created_at?: string
          description?: string | null
          event_date?: string
          id?: string
          next_service_date?: string | null
          notes?: string | null
          odometer_km?: number | null
          updated_at?: string
          vehicle_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_maintenance_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_maintenance_events_workspace_id_vehicle_id_fkey"
            columns: ["workspace_id", "vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      vehicles: {
        Row: {
          archived_at: string | null
          created_at: string
          id: string
          nickname: string | null
          notes: string | null
          registration_number_display: string
          registration_number_normalized: string
          registration_state: string | null
          source_record_id: string | null
          updated_at: string
          vehicle_category: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          id?: string
          nickname?: string | null
          notes?: string | null
          registration_number_display: string
          registration_number_normalized: string
          registration_state?: string | null
          source_record_id?: string | null
          updated_at?: string
          vehicle_category?: string
          workspace_id: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          id?: string
          nickname?: string | null
          notes?: string | null
          registration_number_display?: string
          registration_number_normalized?: string
          registration_state?: string | null
          source_record_id?: string | null
          updated_at?: string
          vehicle_category?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicles_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_members: {
        Row: {
          created_at: string
          id: string
          role: string
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_members_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspaces: {
        Row: {
          created_at: string
          business_currency: string
          created_by: string
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          business_currency?: string
          created_by: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          business_currency?: string
          created_by?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      pull_workspace_changes: {
        Args: {
          p_workspace_id: string
          p_after_revision?: string
          p_limit?: number
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
