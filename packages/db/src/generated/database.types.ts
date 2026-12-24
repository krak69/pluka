export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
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
  public: {
    Tables: {
      assistance_assignments: {
        Row: {
          access_notes: string | null
          assistant_id: string
          created_at: string
          id: string
          instructions: string | null
          parking_notes: string | null
          plan_waypoint_id: string | null
          planned_at: string | null
          race_waypoint_id: string
          sort_order: number
          updated_at: string
          window_after_minutes: number
          window_before_minutes: number
        }
        Insert: {
          access_notes?: string | null
          assistant_id: string
          created_at?: string
          id?: string
          instructions?: string | null
          parking_notes?: string | null
          plan_waypoint_id?: string | null
          planned_at?: string | null
          race_waypoint_id: string
          sort_order?: number
          updated_at?: string
          window_after_minutes?: number
          window_before_minutes?: number
        }
        Update: {
          access_notes?: string | null
          assistant_id?: string
          created_at?: string
          id?: string
          instructions?: string | null
          parking_notes?: string | null
          plan_waypoint_id?: string | null
          planned_at?: string | null
          race_waypoint_id?: string
          sort_order?: number
          updated_at?: string
          window_after_minutes?: number
          window_before_minutes?: number
        }
        Relationships: [
          {
            foreignKeyName: "assistance_assignments_assistant_id_fkey"
            columns: ["assistant_id"]
            isOneToOne: false
            referencedRelation: "race_assistants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assistance_assignments_plan_waypoint_id_fkey"
            columns: ["plan_waypoint_id"]
            isOneToOne: false
            referencedRelation: "plan_waypoints"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assistance_assignments_race_waypoint_id_fkey"
            columns: ["race_waypoint_id"]
            isOneToOne: false
            referencedRelation: "race_waypoints"
            referencedColumns: ["id"]
          },
        ]
      }
      assistance_items: {
        Row: {
          assistance_assignment_id: string
          checked: boolean
          created_at: string
          id: string
          item_type: Database["public"]["Enums"]["assistance_item_type"]
          label: string
          quantity: number
          source_bag_item_id: string | null
          source_nutrition_waypoint_item_id: string | null
          unit: string | null
        }
        Insert: {
          assistance_assignment_id: string
          checked?: boolean
          created_at?: string
          id?: string
          item_type: Database["public"]["Enums"]["assistance_item_type"]
          label: string
          quantity?: number
          source_bag_item_id?: string | null
          source_nutrition_waypoint_item_id?: string | null
          unit?: string | null
        }
        Update: {
          assistance_assignment_id?: string
          checked?: boolean
          created_at?: string
          id?: string
          item_type?: Database["public"]["Enums"]["assistance_item_type"]
          label?: string
          quantity?: number
          source_bag_item_id?: string | null
          source_nutrition_waypoint_item_id?: string | null
          unit?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assistance_items_assistance_assignment_id_fkey"
            columns: ["assistance_assignment_id"]
            isOneToOne: false
            referencedRelation: "assistance_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assistance_items_source_bag_item_id_fkey"
            columns: ["source_bag_item_id"]
            isOneToOne: false
            referencedRelation: "bag_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assistance_items_source_nutrition_waypoint_item_id_fkey"
            columns: ["source_nutrition_waypoint_item_id"]
            isOneToOne: false
            referencedRelation: "nutrition_waypoint_items"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_access_tokens: {
        Row: {
          assistant_id: string
          created_at: string
          expires_at: string | null
          id: string
          last_used_at: string | null
          revoked_at: string | null
          token_hash: string
        }
        Insert: {
          assistant_id: string
          created_at?: string
          expires_at?: string | null
          id?: string
          last_used_at?: string | null
          revoked_at?: string | null
          token_hash: string
        }
        Update: {
          assistant_id?: string
          created_at?: string
          expires_at?: string | null
          id?: string
          last_used_at?: string | null
          revoked_at?: string | null
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "assistant_access_tokens_assistant_id_fkey"
            columns: ["assistant_id"]
            isOneToOne: false
            referencedRelation: "race_assistants"
            referencedColumns: ["id"]
          },
        ]
      }
      bag_items: {
        Row: {
          bag_id: string
          checked: boolean
          created_at: string
          equipment_item_id: string | null
          id: string
          item_type: Database["public"]["Enums"]["bag_item_type"]
          label: string | null
          quantity: number
          unit: string | null
          user_nutrition_product_id: string | null
        }
        Insert: {
          bag_id: string
          checked?: boolean
          created_at?: string
          equipment_item_id?: string | null
          id?: string
          item_type: Database["public"]["Enums"]["bag_item_type"]
          label?: string | null
          quantity?: number
          unit?: string | null
          user_nutrition_product_id?: string | null
        }
        Update: {
          bag_id?: string
          checked?: boolean
          created_at?: string
          equipment_item_id?: string | null
          id?: string
          item_type?: Database["public"]["Enums"]["bag_item_type"]
          label?: string | null
          quantity?: number
          unit?: string | null
          user_nutrition_product_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bag_items_bag_id_fkey"
            columns: ["bag_id"]
            isOneToOne: false
            referencedRelation: "bags"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bag_items_equipment_item_id_fkey"
            columns: ["equipment_item_id"]
            isOneToOne: false
            referencedRelation: "equipment_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bag_items_user_nutrition_product_id_fkey"
            columns: ["user_nutrition_product_id"]
            isOneToOne: false
            referencedRelation: "user_nutrition_products"
            referencedColumns: ["id"]
          },
        ]
      }
      bag_suggestion_dismissals: {
        Row: {
          created_at: string
          participant_race_id: string
          suggestion_key: string
        }
        Insert: {
          created_at?: string
          participant_race_id: string
          suggestion_key: string
        }
        Update: {
          created_at?: string
          participant_race_id?: string
          suggestion_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "bag_suggestion_dismissals_participant_race_id_fkey"
            columns: ["participant_race_id"]
            isOneToOne: false
            referencedRelation: "participant_races"
            referencedColumns: ["id"]
          },
        ]
      }
      bags: {
        Row: {
          assigned_assistant_id: string | null
          bag_type: Database["public"]["Enums"]["bag_type"]
          created_at: string
          id: string
          name: string
          notes: string | null
          participant_race_id: string
          race_waypoint_id: string | null
          updated_at: string
        }
        Insert: {
          assigned_assistant_id?: string | null
          bag_type: Database["public"]["Enums"]["bag_type"]
          created_at?: string
          id?: string
          name: string
          notes?: string | null
          participant_race_id: string
          race_waypoint_id?: string | null
          updated_at?: string
        }
        Update: {
          assigned_assistant_id?: string | null
          bag_type?: Database["public"]["Enums"]["bag_type"]
          created_at?: string
          id?: string
          name?: string
          notes?: string | null
          participant_race_id?: string
          race_waypoint_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bags_participant_race_id_fkey"
            columns: ["participant_race_id"]
            isOneToOne: false
            referencedRelation: "participant_races"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bags_race_waypoint_id_fkey"
            columns: ["race_waypoint_id"]
            isOneToOne: false
            referencedRelation: "race_waypoints"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_bags_assigned_assistant"
            columns: ["assigned_assistant_id"]
            isOneToOne: false
            referencedRelation: "race_assistants"
            referencedColumns: ["id"]
          },
        ]
      }
      beta_access_grants: {
        Row: {
          created_at: string
          created_by_user_id: string | null
          ends_at: string | null
          id: string
          participant_race_id: string | null
          reason: string | null
          revoke_reason: string | null
          revoked_at: string | null
          scope_type: Database["public"]["Enums"]["entitlement_scope_type"]
          starts_at: string
          status: Database["public"]["Enums"]["entitlement_status"]
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          created_by_user_id?: string | null
          ends_at?: string | null
          id?: string
          participant_race_id?: string | null
          reason?: string | null
          revoke_reason?: string | null
          revoked_at?: string | null
          scope_type: Database["public"]["Enums"]["entitlement_scope_type"]
          starts_at?: string
          status?: Database["public"]["Enums"]["entitlement_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          created_by_user_id?: string | null
          ends_at?: string | null
          id?: string
          participant_race_id?: string | null
          reason?: string | null
          revoke_reason?: string | null
          revoked_at?: string | null
          scope_type?: Database["public"]["Enums"]["entitlement_scope_type"]
          starts_at?: string
          status?: Database["public"]["Enums"]["entitlement_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "beta_access_grants_created_by_user_id_fkey"
            columns: ["created_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "beta_access_grants_participant_race_id_fkey"
            columns: ["participant_race_id"]
            isOneToOne: false
            referencedRelation: "participant_races"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "beta_access_grants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_products: {
        Row: {
          active: boolean
          amount_minor: number
          created_at: string
          currency: string
          kind: Database["public"]["Enums"]["entitlement_kind"]
          label: string
          product_key: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          amount_minor: number
          created_at?: string
          currency?: string
          kind: Database["public"]["Enums"]["entitlement_kind"]
          label: string
          product_key: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          amount_minor?: number
          created_at?: string
          currency?: string
          kind?: Database["public"]["Enums"]["entitlement_kind"]
          label?: string
          product_key?: string
          updated_at?: string
        }
        Relationships: []
      }
      community_posts: {
        Row: {
          author_user_id: string | null
          body: string
          created_at: string
          hidden_note: string | null
          hidden_reason: Database["public"]["Enums"]["report_reason"] | null
          id: string
          status: Database["public"]["Enums"]["community_content_status"]
          thread_id: string
          updated_at: string
        }
        Insert: {
          author_user_id?: string | null
          body: string
          created_at?: string
          hidden_note?: string | null
          hidden_reason?: Database["public"]["Enums"]["report_reason"] | null
          id?: string
          status?: Database["public"]["Enums"]["community_content_status"]
          thread_id: string
          updated_at?: string
        }
        Update: {
          author_user_id?: string | null
          body?: string
          created_at?: string
          hidden_note?: string | null
          hidden_reason?: Database["public"]["Enums"]["report_reason"] | null
          id?: string
          status?: Database["public"]["Enums"]["community_content_status"]
          thread_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_posts_author_user_id_fkey"
            columns: ["author_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_posts_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "community_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      community_reactions: {
        Row: {
          created_at: string
          id: string
          post_id: string | null
          reaction_type: Database["public"]["Enums"]["reaction_type"]
          thread_id: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          post_id?: string | null
          reaction_type?: Database["public"]["Enums"]["reaction_type"]
          thread_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          post_id?: string | null
          reaction_type?: Database["public"]["Enums"]["reaction_type"]
          thread_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_reactions_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "community_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_reactions_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "community_threads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_reactions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      community_reports: {
        Row: {
          created_at: string
          details: string | null
          id: string
          post_id: string | null
          reason: Database["public"]["Enums"]["report_reason"]
          reporter_user_id: string | null
          resolved_at: string | null
          status: Database["public"]["Enums"]["report_status"]
          thread_id: string | null
        }
        Insert: {
          created_at?: string
          details?: string | null
          id?: string
          post_id?: string | null
          reason: Database["public"]["Enums"]["report_reason"]
          reporter_user_id?: string | null
          resolved_at?: string | null
          status?: Database["public"]["Enums"]["report_status"]
          thread_id?: string | null
        }
        Update: {
          created_at?: string
          details?: string | null
          id?: string
          post_id?: string | null
          reason?: Database["public"]["Enums"]["report_reason"]
          reporter_user_id?: string | null
          resolved_at?: string | null
          status?: Database["public"]["Enums"]["report_status"]
          thread_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "community_reports_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "community_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_reports_reporter_user_id_fkey"
            columns: ["reporter_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_reports_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "community_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      community_threads: {
        Row: {
          author_user_id: string | null
          body: string
          category: Database["public"]["Enums"]["community_category"]
          created_at: string
          edition_id: string
          hidden_note: string | null
          hidden_reason: Database["public"]["Enums"]["report_reason"] | null
          id: string
          linked_segment_id: string | null
          linked_waypoint_id: string | null
          race_id: string | null
          status: Database["public"]["Enums"]["community_content_status"]
          title: string
          updated_at: string
        }
        Insert: {
          author_user_id?: string | null
          body: string
          category: Database["public"]["Enums"]["community_category"]
          created_at?: string
          edition_id: string
          hidden_note?: string | null
          hidden_reason?: Database["public"]["Enums"]["report_reason"] | null
          id?: string
          linked_segment_id?: string | null
          linked_waypoint_id?: string | null
          race_id?: string | null
          status?: Database["public"]["Enums"]["community_content_status"]
          title: string
          updated_at?: string
        }
        Update: {
          author_user_id?: string | null
          body?: string
          category?: Database["public"]["Enums"]["community_category"]
          created_at?: string
          edition_id?: string
          hidden_note?: string | null
          hidden_reason?: Database["public"]["Enums"]["report_reason"] | null
          id?: string
          linked_segment_id?: string | null
          linked_waypoint_id?: string | null
          race_id?: string | null
          status?: Database["public"]["Enums"]["community_content_status"]
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_threads_author_user_id_fkey"
            columns: ["author_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_threads_edition_id_fkey"
            columns: ["edition_id"]
            isOneToOne: false
            referencedRelation: "editions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_threads_linked_segment_id_fkey"
            columns: ["linked_segment_id"]
            isOneToOne: false
            referencedRelation: "race_segments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_threads_linked_waypoint_id_fkey"
            columns: ["linked_waypoint_id"]
            isOneToOne: false
            referencedRelation: "race_waypoints"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_threads_race_id_fkey"
            columns: ["race_id"]
            isOneToOne: false
            referencedRelation: "races"
            referencedColumns: ["id"]
          },
        ]
      }
      condition_periods: {
        Row: {
          condition_type: Database["public"]["Enums"]["detected_condition_type"]
          created_at: string
          end_datetime: string
          end_elapsed_seconds: number | null
          end_point_key: string | null
          id: string
          label: string | null
          severity: number | null
          source: Database["public"]["Enums"]["condition_source"]
          start_datetime: string
          start_elapsed_seconds: number | null
          start_point_key: string | null
          summary: Json
          weather_run_id: string
        }
        Insert: {
          condition_type: Database["public"]["Enums"]["detected_condition_type"]
          created_at?: string
          end_datetime: string
          end_elapsed_seconds?: number | null
          end_point_key?: string | null
          id?: string
          label?: string | null
          severity?: number | null
          source: Database["public"]["Enums"]["condition_source"]
          start_datetime: string
          start_elapsed_seconds?: number | null
          start_point_key?: string | null
          summary?: Json
          weather_run_id: string
        }
        Update: {
          condition_type?: Database["public"]["Enums"]["detected_condition_type"]
          created_at?: string
          end_datetime?: string
          end_elapsed_seconds?: number | null
          end_point_key?: string | null
          id?: string
          label?: string | null
          severity?: number | null
          source?: Database["public"]["Enums"]["condition_source"]
          start_datetime?: string
          start_elapsed_seconds?: number | null
          start_point_key?: string | null
          summary?: Json
          weather_run_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "condition_periods_weather_run_id_fkey"
            columns: ["weather_run_id"]
            isOneToOne: false
            referencedRelation: "weather_forecast_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      condition_proposals: {
        Row: {
          applied_at: string | null
          before_payload: Json
          condition_period_id: string
          created_at: string
          dismissed_at: string | null
          id: string
          impact_payload: Json
          outing_id: string | null
          participant_race_id: string | null
          proposed_payload: Json
          status: Database["public"]["Enums"]["proposal_status"]
          target_module: Database["public"]["Enums"]["proposal_target_module"]
          user_id: string
        }
        Insert: {
          applied_at?: string | null
          before_payload?: Json
          condition_period_id: string
          created_at?: string
          dismissed_at?: string | null
          id?: string
          impact_payload?: Json
          outing_id?: string | null
          participant_race_id?: string | null
          proposed_payload?: Json
          status?: Database["public"]["Enums"]["proposal_status"]
          target_module: Database["public"]["Enums"]["proposal_target_module"]
          user_id: string
        }
        Update: {
          applied_at?: string | null
          before_payload?: Json
          condition_period_id?: string
          created_at?: string
          dismissed_at?: string | null
          id?: string
          impact_payload?: Json
          outing_id?: string | null
          participant_race_id?: string | null
          proposed_payload?: Json
          status?: Database["public"]["Enums"]["proposal_status"]
          target_module?: Database["public"]["Enums"]["proposal_target_module"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "condition_proposals_condition_period_id_fkey"
            columns: ["condition_period_id"]
            isOneToOne: false
            referencedRelation: "condition_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "condition_proposals_outing_id_fkey"
            columns: ["outing_id"]
            isOneToOne: false
            referencedRelation: "outings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "condition_proposals_participant_race_id_fkey"
            columns: ["participant_race_id"]
            isOneToOne: false
            referencedRelation: "participant_races"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "condition_proposals_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      edition_status_transitions: {
        Row: {
          actor_user_id: string | null
          created_at: string
          edition_id: string
          from_status: Database["public"]["Enums"]["edition_status"]
          id: string
          to_status: Database["public"]["Enums"]["edition_status"]
        }
        Insert: {
          actor_user_id?: string | null
          created_at?: string
          edition_id: string
          from_status: Database["public"]["Enums"]["edition_status"]
          id?: string
          to_status: Database["public"]["Enums"]["edition_status"]
        }
        Update: {
          actor_user_id?: string | null
          created_at?: string
          edition_id?: string
          from_status?: Database["public"]["Enums"]["edition_status"]
          id?: string
          to_status?: Database["public"]["Enums"]["edition_status"]
        }
        Relationships: [
          {
            foreignKeyName: "edition_status_transitions_actor_user_id_fkey"
            columns: ["actor_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "edition_status_transitions_edition_id_fkey"
            columns: ["edition_id"]
            isOneToOne: false
            referencedRelation: "editions"
            referencedColumns: ["id"]
          },
        ]
      }
      editions: {
        Row: {
          bib_pickup_starts_at: string | null
          created_at: string
          end_date: string | null
          event_id: string
          id: string
          participants_included: boolean
          partner_sales_enabled: boolean
          registration_closes_at: string | null
          registration_opens_at: string | null
          registration_url: string | null
          slug: string
          start_date: string
          status: Database["public"]["Enums"]["edition_status"]
          updated_at: string
          year: number
        }
        Insert: {
          bib_pickup_starts_at?: string | null
          created_at?: string
          end_date?: string | null
          event_id: string
          id?: string
          participants_included?: boolean
          partner_sales_enabled?: boolean
          registration_closes_at?: string | null
          registration_opens_at?: string | null
          registration_url?: string | null
          slug: string
          start_date: string
          status?: Database["public"]["Enums"]["edition_status"]
          updated_at?: string
          year: number
        }
        Update: {
          bib_pickup_starts_at?: string | null
          created_at?: string
          end_date?: string | null
          event_id?: string
          id?: string
          participants_included?: boolean
          partner_sales_enabled?: boolean
          registration_closes_at?: string | null
          registration_opens_at?: string | null
          registration_url?: string | null
          slug?: string
          start_date?: string
          status?: Database["public"]["Enums"]["edition_status"]
          updated_at?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "editions_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      emergency_contacts: {
        Row: {
          created_at: string
          explicit_consent_at: string
          first_name: string
          id: string
          last_name: string | null
          organization_share_consent_at: string | null
          participant_race_id: string
          phone: string
          relationship_label: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          explicit_consent_at: string
          first_name: string
          id?: string
          last_name?: string | null
          organization_share_consent_at?: string | null
          participant_race_id: string
          phone: string
          relationship_label?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          explicit_consent_at?: string
          first_name?: string
          id?: string
          last_name?: string | null
          organization_share_consent_at?: string | null
          participant_race_id?: string
          phone?: string
          relationship_label?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "emergency_contacts_participant_race_id_fkey"
            columns: ["participant_race_id"]
            isOneToOne: true
            referencedRelation: "participant_races"
            referencedColumns: ["id"]
          },
        ]
      }
      enrichment_import_rows: {
        Row: {
          candidate_matches: Json
          created_at: string
          enrichment_import_id: string
          id: string
          match_status: Database["public"]["Enums"]["enrichment_match_status"]
          matched_participant_race_id: string | null
          raw_data: Json
          reviewed_at: string | null
          reviewed_by_user_id: string | null
          row_number: number
        }
        Insert: {
          candidate_matches?: Json
          created_at?: string
          enrichment_import_id: string
          id?: string
          match_status?: Database["public"]["Enums"]["enrichment_match_status"]
          matched_participant_race_id?: string | null
          raw_data: Json
          reviewed_at?: string | null
          reviewed_by_user_id?: string | null
          row_number: number
        }
        Update: {
          candidate_matches?: Json
          created_at?: string
          enrichment_import_id?: string
          id?: string
          match_status?: Database["public"]["Enums"]["enrichment_match_status"]
          matched_participant_race_id?: string | null
          raw_data?: Json
          reviewed_at?: string | null
          reviewed_by_user_id?: string | null
          row_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "enrichment_import_rows_enrichment_import_id_fkey"
            columns: ["enrichment_import_id"]
            isOneToOne: false
            referencedRelation: "enrichment_imports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrichment_import_rows_matched_participant_race_id_fkey"
            columns: ["matched_participant_race_id"]
            isOneToOne: false
            referencedRelation: "participant_races"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrichment_import_rows_reviewed_by_user_id_fkey"
            columns: ["reviewed_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      enrichment_imports: {
        Row: {
          created_at: string
          created_by_user_id: string | null
          id: string
          organization_id: string
          provider: Database["public"]["Enums"]["enrichment_provider"]
          race_id: string
          status: Database["public"]["Enums"]["import_status"]
          storage_path: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by_user_id?: string | null
          id?: string
          organization_id: string
          provider: Database["public"]["Enums"]["enrichment_provider"]
          race_id: string
          status?: Database["public"]["Enums"]["import_status"]
          storage_path: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by_user_id?: string | null
          id?: string
          organization_id?: string
          provider?: Database["public"]["Enums"]["enrichment_provider"]
          race_id?: string
          status?: Database["public"]["Enums"]["import_status"]
          storage_path?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "enrichment_imports_created_by_user_id_fkey"
            columns: ["created_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrichment_imports_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrichment_imports_race_id_fkey"
            columns: ["race_id"]
            isOneToOne: false
            referencedRelation: "races"
            referencedColumns: ["id"]
          },
        ]
      }
      entitlement_usage: {
        Row: {
          capability: string
          entitlement_id: string
          id: string
          metadata: Json
          occurred_at: string
          outing_id: string | null
          participant_race_id: string | null
          usage_key: string
          user_id: string
        }
        Insert: {
          capability: string
          entitlement_id: string
          id?: string
          metadata?: Json
          occurred_at?: string
          outing_id?: string | null
          participant_race_id?: string | null
          usage_key: string
          user_id: string
        }
        Update: {
          capability?: string
          entitlement_id?: string
          id?: string
          metadata?: Json
          occurred_at?: string
          outing_id?: string | null
          participant_race_id?: string | null
          usage_key?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "entitlement_usage_entitlement_id_fkey"
            columns: ["entitlement_id"]
            isOneToOne: false
            referencedRelation: "entitlements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entitlement_usage_outing_id_fkey"
            columns: ["outing_id"]
            isOneToOne: false
            referencedRelation: "outings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entitlement_usage_participant_race_id_fkey"
            columns: ["participant_race_id"]
            isOneToOne: false
            referencedRelation: "participant_races"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entitlement_usage_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      entitlements: {
        Row: {
          created_at: string
          ends_at: string | null
          external_reference: string | null
          grant_reason: string | null
          granted_by_user_id: string | null
          id: string
          kind: Database["public"]["Enums"]["entitlement_kind"]
          metadata: Json
          organization_id: string | null
          participant_race_id: string | null
          revoke_reason: string | null
          revoked_at: string | null
          revoked_by_user_id: string | null
          scope_type: Database["public"]["Enums"]["entitlement_scope_type"]
          source: Database["public"]["Enums"]["entitlement_source"]
          starts_at: string
          status: Database["public"]["Enums"]["entitlement_status"]
          updated_at: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          ends_at?: string | null
          external_reference?: string | null
          grant_reason?: string | null
          granted_by_user_id?: string | null
          id?: string
          kind: Database["public"]["Enums"]["entitlement_kind"]
          metadata?: Json
          organization_id?: string | null
          participant_race_id?: string | null
          revoke_reason?: string | null
          revoked_at?: string | null
          revoked_by_user_id?: string | null
          scope_type: Database["public"]["Enums"]["entitlement_scope_type"]
          source: Database["public"]["Enums"]["entitlement_source"]
          starts_at?: string
          status?: Database["public"]["Enums"]["entitlement_status"]
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          ends_at?: string | null
          external_reference?: string | null
          grant_reason?: string | null
          granted_by_user_id?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["entitlement_kind"]
          metadata?: Json
          organization_id?: string | null
          participant_race_id?: string | null
          revoke_reason?: string | null
          revoked_at?: string | null
          revoked_by_user_id?: string | null
          scope_type?: Database["public"]["Enums"]["entitlement_scope_type"]
          source?: Database["public"]["Enums"]["entitlement_source"]
          starts_at?: string
          status?: Database["public"]["Enums"]["entitlement_status"]
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "entitlements_granted_by_user_id_fkey"
            columns: ["granted_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entitlements_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entitlements_participant_race_id_fkey"
            columns: ["participant_race_id"]
            isOneToOne: false
            referencedRelation: "participant_races"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entitlements_revoked_by_user_id_fkey"
            columns: ["revoked_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entitlements_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      equipment_items: {
        Row: {
          canonical_key: string | null
          category: Database["public"]["Enums"]["equipment_category"]
          created_at: string
          id: string
          name: string
          updated_at: string
        }
        Insert: {
          canonical_key?: string | null
          category: Database["public"]["Enums"]["equipment_category"]
          created_at?: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          canonical_key?: string | null
          category?: Database["public"]["Enums"]["equipment_category"]
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      event_partners: {
        Row: {
          category: string | null
          created_at: string
          edition_id: string
          id: string
          is_active: boolean
          logo_url: string | null
          name: string
          sort_order: number
          updated_at: string
          website_url: string | null
        }
        Insert: {
          category?: string | null
          created_at?: string
          edition_id: string
          id?: string
          is_active?: boolean
          logo_url?: string | null
          name: string
          sort_order?: number
          updated_at?: string
          website_url?: string | null
        }
        Update: {
          category?: string | null
          created_at?: string
          edition_id?: string
          id?: string
          is_active?: boolean
          logo_url?: string | null
          name?: string
          sort_order?: number
          updated_at?: string
          website_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_partners_edition_id_fkey"
            columns: ["edition_id"]
            isOneToOne: false
            referencedRelation: "editions"
            referencedColumns: ["id"]
          },
        ]
      }
      event_site_figures: {
        Row: {
          created_at: string
          event_id: string
          id: string
          label: string
          sort_order: number
          value: string
        }
        Insert: {
          created_at?: string
          event_id: string
          id?: string
          label: string
          sort_order: number
          value: string
        }
        Update: {
          created_at?: string
          event_id?: string
          id?: string
          label?: string
          sort_order?: number
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_site_figures_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "event_sites"
            referencedColumns: ["event_id"]
          },
        ]
      }
      event_site_gallery: {
        Row: {
          alt: string | null
          created_at: string
          event_id: string
          id: string
          path: string
          sort_order: number
        }
        Insert: {
          alt?: string | null
          created_at?: string
          event_id: string
          id?: string
          path: string
          sort_order: number
        }
        Update: {
          alt?: string | null
          created_at?: string
          event_id?: string
          id?: string
          path?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "event_site_gallery_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "event_sites"
            referencedColumns: ["event_id"]
          },
        ]
      }
      event_site_program_items: {
        Row: {
          created_at: string
          edition_id: string
          id: string
          location: string | null
          starts_at: string
          timezone: string
          title: string
        }
        Insert: {
          created_at?: string
          edition_id: string
          id?: string
          location?: string | null
          starts_at: string
          timezone: string
          title: string
        }
        Update: {
          created_at?: string
          edition_id?: string
          id?: string
          location?: string | null
          starts_at?: string
          timezone?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_site_program_items_edition_id_fkey"
            columns: ["edition_id"]
            isOneToOne: false
            referencedRelation: "editions"
            referencedColumns: ["id"]
          },
        ]
      }
      event_site_sections: {
        Row: {
          body: string
          created_at: string
          event_id: string
          id: string
          moment: Database["public"]["Enums"]["event_site_moment"]
          sort_order: number
          title: string
          topic_key: string | null
        }
        Insert: {
          body: string
          created_at?: string
          event_id: string
          id?: string
          moment?: Database["public"]["Enums"]["event_site_moment"]
          sort_order: number
          title: string
          topic_key?: string | null
        }
        Update: {
          body?: string
          created_at?: string
          event_id?: string
          id?: string
          moment?: Database["public"]["Enums"]["event_site_moment"]
          sort_order?: number
          title?: string
          topic_key?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_site_sections_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "event_sites"
            referencedColumns: ["event_id"]
          },
        ]
      }
      event_sites: {
        Row: {
          accent_color: string | null
          contact_email: string | null
          cover_path: string | null
          created_at: string
          event_id: string
          facebook_url: string | null
          heading_font: string | null
          instagram_url: string | null
          live_url: string | null
          logo_path: string | null
          newsletter_url: string | null
          presentation: string | null
          published_at: string | null
          published_by_user_id: string | null
          results_url: string | null
          status: Database["public"]["Enums"]["event_site_status"]
          strava_url: string | null
          suspended_at: string | null
          updated_at: string
          updated_by_user_id: string | null
          venue: string | null
          video_id: string | null
          video_provider: string | null
          volunteers_contact_name: string | null
          volunteers_email: string | null
          volunteers_phone: string | null
          volunteers_photo_path: string | null
          volunteers_text: string | null
          volunteers_url: string | null
        }
        Insert: {
          accent_color?: string | null
          contact_email?: string | null
          cover_path?: string | null
          created_at?: string
          event_id: string
          facebook_url?: string | null
          heading_font?: string | null
          instagram_url?: string | null
          live_url?: string | null
          logo_path?: string | null
          newsletter_url?: string | null
          presentation?: string | null
          published_at?: string | null
          published_by_user_id?: string | null
          results_url?: string | null
          status?: Database["public"]["Enums"]["event_site_status"]
          strava_url?: string | null
          suspended_at?: string | null
          updated_at?: string
          updated_by_user_id?: string | null
          venue?: string | null
          video_id?: string | null
          video_provider?: string | null
          volunteers_contact_name?: string | null
          volunteers_email?: string | null
          volunteers_phone?: string | null
          volunteers_photo_path?: string | null
          volunteers_text?: string | null
          volunteers_url?: string | null
        }
        Update: {
          accent_color?: string | null
          contact_email?: string | null
          cover_path?: string | null
          created_at?: string
          event_id?: string
          facebook_url?: string | null
          heading_font?: string | null
          instagram_url?: string | null
          live_url?: string | null
          logo_path?: string | null
          newsletter_url?: string | null
          presentation?: string | null
          published_at?: string | null
          published_by_user_id?: string | null
          results_url?: string | null
          status?: Database["public"]["Enums"]["event_site_status"]
          strava_url?: string | null
          suspended_at?: string | null
          updated_at?: string
          updated_by_user_id?: string | null
          venue?: string | null
          video_id?: string | null
          video_provider?: string | null
          volunteers_contact_name?: string | null
          volunteers_email?: string | null
          volunteers_phone?: string | null
          volunteers_photo_path?: string | null
          volunteers_text?: string | null
          volunteers_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_sites_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_sites_published_by_user_id_fkey"
            columns: ["published_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_sites_updated_by_user_id_fkey"
            columns: ["updated_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      event_status_transitions: {
        Row: {
          actor_user_id: string | null
          created_at: string
          event_id: string
          from_status: Database["public"]["Enums"]["record_status"]
          id: string
          to_status: Database["public"]["Enums"]["record_status"]
        }
        Insert: {
          actor_user_id?: string | null
          created_at?: string
          event_id: string
          from_status: Database["public"]["Enums"]["record_status"]
          id?: string
          to_status: Database["public"]["Enums"]["record_status"]
        }
        Update: {
          actor_user_id?: string | null
          created_at?: string
          event_id?: string
          from_status?: Database["public"]["Enums"]["record_status"]
          id?: string
          to_status?: Database["public"]["Enums"]["record_status"]
        }
        Relationships: [
          {
            foreignKeyName: "event_status_transitions_actor_user_id_fkey"
            columns: ["actor_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_status_transitions_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          city: string | null
          country_code: string | null
          created_at: string
          description: string | null
          id: string
          logo_url: string | null
          management_status: Database["public"]["Enums"]["management_status"]
          name: string
          official_website_url: string | null
          organization_id: string | null
          slug: string
          sport_type: Database["public"]["Enums"]["sport_type"]
          status: Database["public"]["Enums"]["record_status"]
          updated_at: string
        }
        Insert: {
          city?: string | null
          country_code?: string | null
          created_at?: string
          description?: string | null
          id?: string
          logo_url?: string | null
          management_status?: Database["public"]["Enums"]["management_status"]
          name: string
          official_website_url?: string | null
          organization_id?: string | null
          slug: string
          sport_type?: Database["public"]["Enums"]["sport_type"]
          status?: Database["public"]["Enums"]["record_status"]
          updated_at?: string
        }
        Update: {
          city?: string | null
          country_code?: string | null
          created_at?: string
          description?: string | null
          id?: string
          logo_url?: string | null
          management_status?: Database["public"]["Enums"]["management_status"]
          name?: string
          official_website_url?: string | null
          organization_id?: string | null
          slug?: string
          sport_type?: Database["public"]["Enums"]["sport_type"]
          status?: Database["public"]["Enums"]["record_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      fact_sources: {
        Row: {
          article_label: string | null
          created_at: string
          excerpt: string | null
          fact_version_id: string
          id: string
          is_primary: boolean
          locator: Json
          page_end: number | null
          page_start: number | null
          section_label: string | null
          source_id: string
          source_snapshot_id: string
        }
        Insert: {
          article_label?: string | null
          created_at?: string
          excerpt?: string | null
          fact_version_id: string
          id?: string
          is_primary?: boolean
          locator?: Json
          page_end?: number | null
          page_start?: number | null
          section_label?: string | null
          source_id: string
          source_snapshot_id: string
        }
        Update: {
          article_label?: string | null
          created_at?: string
          excerpt?: string | null
          fact_version_id?: string
          id?: string
          is_primary?: boolean
          locator?: Json
          page_end?: number | null
          page_start?: number | null
          section_label?: string | null
          source_id?: string
          source_snapshot_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fact_sources_fact_version_id_fkey"
            columns: ["fact_version_id"]
            isOneToOne: false
            referencedRelation: "race_fact_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fact_sources_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fact_sources_source_snapshot_id_fkey"
            columns: ["source_snapshot_id"]
            isOneToOne: false
            referencedRelation: "source_snapshots"
            referencedColumns: ["id"]
          },
        ]
      }
      guides: {
        Row: {
          body: Json | null
          created_at: string
          created_by: string | null
          description: string | null
          first_published_at: string | null
          h1: string | null
          id: string
          published_at: string | null
          related_href: string | null
          related_label: string | null
          reviewed_on: string | null
          slug: string
          source: string
          status: string
          title: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          body?: Json | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          first_published_at?: string | null
          h1?: string | null
          id?: string
          published_at?: string | null
          related_href?: string | null
          related_label?: string | null
          reviewed_on?: string | null
          slug: string
          source: string
          status?: string
          title?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          body?: Json | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          first_published_at?: string | null
          h1?: string | null
          id?: string
          published_at?: string | null
          related_href?: string | null
          related_label?: string | null
          reviewed_on?: string | null
          slug?: string
          source?: string
          status?: string
          title?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      library_templates: {
        Row: {
          created_at: string
          id: string
          name: string
          payload: Json
          template_type: Database["public"]["Enums"]["template_type"]
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          payload?: Json
          template_type: Database["public"]["Enums"]["template_type"]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          payload?: Json
          template_type?: Database["public"]["Enums"]["template_type"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "library_templates_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      nutrition_condition_ranges: {
        Row: {
          caffeine_distribution_weight: number
          carbs_target_g_per_hour: number | null
          created_at: string
          end_elapsed_seconds: number
          hydration_target_ml_per_hour: number | null
          id: string
          nutrition_condition_id: string
          sodium_target_mg_per_hour: number | null
          source: Database["public"]["Enums"]["condition_range_source"]
          source_condition_period_id: string | null
          start_elapsed_seconds: number
        }
        Insert: {
          caffeine_distribution_weight?: number
          carbs_target_g_per_hour?: number | null
          created_at?: string
          end_elapsed_seconds: number
          hydration_target_ml_per_hour?: number | null
          id?: string
          nutrition_condition_id: string
          sodium_target_mg_per_hour?: number | null
          source?: Database["public"]["Enums"]["condition_range_source"]
          source_condition_period_id?: string | null
          start_elapsed_seconds: number
        }
        Update: {
          caffeine_distribution_weight?: number
          carbs_target_g_per_hour?: number | null
          created_at?: string
          end_elapsed_seconds?: number
          hydration_target_ml_per_hour?: number | null
          id?: string
          nutrition_condition_id?: string
          sodium_target_mg_per_hour?: number | null
          source?: Database["public"]["Enums"]["condition_range_source"]
          source_condition_period_id?: string | null
          start_elapsed_seconds?: number
        }
        Relationships: [
          {
            foreignKeyName: "fk_nutrition_range_condition_period"
            columns: ["source_condition_period_id"]
            isOneToOne: false
            referencedRelation: "condition_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nutrition_condition_ranges_nutrition_condition_id_fkey"
            columns: ["nutrition_condition_id"]
            isOneToOne: false
            referencedRelation: "nutrition_conditions"
            referencedColumns: ["id"]
          },
        ]
      }
      nutrition_conditions: {
        Row: {
          carbs_g_per_hour: number | null
          condition_type: Database["public"]["Enums"]["nutrition_condition_type"]
          created_at: string
          enabled: boolean
          hydration_ml_per_hour: number | null
          id: string
          label: string | null
          nutrition_plan_id: string
          sodium_mg_per_hour: number | null
        }
        Insert: {
          carbs_g_per_hour?: number | null
          condition_type: Database["public"]["Enums"]["nutrition_condition_type"]
          created_at?: string
          enabled?: boolean
          hydration_ml_per_hour?: number | null
          id?: string
          label?: string | null
          nutrition_plan_id: string
          sodium_mg_per_hour?: number | null
        }
        Update: {
          carbs_g_per_hour?: number | null
          condition_type?: Database["public"]["Enums"]["nutrition_condition_type"]
          created_at?: string
          enabled?: boolean
          hydration_ml_per_hour?: number | null
          id?: string
          label?: string | null
          nutrition_plan_id?: string
          sodium_mg_per_hour?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "nutrition_conditions_nutrition_plan_id_fkey"
            columns: ["nutrition_plan_id"]
            isOneToOne: false
            referencedRelation: "nutrition_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      nutrition_plans: {
        Row: {
          aid_buffer: boolean
          aid_drink_waypoint_ids: string[]
          bladder_ml: number | null
          caffeine_spread: string
          caffeine_target_total_mg: number | null
          carbs_target_g_per_hour: number
          confirmed_at: string | null
          created_at: string
          enabled: boolean
          engine_config_version: string | null
          engine_version: string
          flask_capacity_ml: number
          flask_count: number
          generated_at: string
          hydration_target_ml_per_hour: number
          id: string
          input_hash: string | null
          input_snapshot: Json
          last_recalculated_at: string | null
          no_refill_waypoint_ids: string[]
          outing_id: string | null
          placement_density: string
          placement_interval_minutes: number | null
          placement_mode: string
          race_plan_id: string | null
          reserve_percent: number
          selected_user_product_ids: string[]
          sodium_target_mg_per_hour: number
          supply_assistance_waypoint_ids: string[]
          supply_bag_waypoint_ids: string[]
          supply_start_waypoint_ids: string[]
          updated_at: string
          water_share_percent: number
        }
        Insert: {
          aid_buffer?: boolean
          aid_drink_waypoint_ids?: string[]
          bladder_ml?: number | null
          caffeine_spread?: string
          caffeine_target_total_mg?: number | null
          carbs_target_g_per_hour: number
          confirmed_at?: string | null
          created_at?: string
          enabled?: boolean
          engine_config_version?: string | null
          engine_version: string
          flask_capacity_ml?: number
          flask_count?: number
          generated_at?: string
          hydration_target_ml_per_hour: number
          id?: string
          input_hash?: string | null
          input_snapshot?: Json
          last_recalculated_at?: string | null
          no_refill_waypoint_ids?: string[]
          outing_id?: string | null
          placement_density?: string
          placement_interval_minutes?: number | null
          placement_mode?: string
          race_plan_id?: string | null
          reserve_percent?: number
          selected_user_product_ids?: string[]
          sodium_target_mg_per_hour: number
          supply_assistance_waypoint_ids?: string[]
          supply_bag_waypoint_ids?: string[]
          supply_start_waypoint_ids?: string[]
          updated_at?: string
          water_share_percent?: number
        }
        Update: {
          aid_buffer?: boolean
          aid_drink_waypoint_ids?: string[]
          bladder_ml?: number | null
          caffeine_spread?: string
          caffeine_target_total_mg?: number | null
          carbs_target_g_per_hour?: number
          confirmed_at?: string | null
          created_at?: string
          enabled?: boolean
          engine_config_version?: string | null
          engine_version?: string
          flask_capacity_ml?: number
          flask_count?: number
          generated_at?: string
          hydration_target_ml_per_hour?: number
          id?: string
          input_hash?: string | null
          input_snapshot?: Json
          last_recalculated_at?: string | null
          no_refill_waypoint_ids?: string[]
          outing_id?: string | null
          placement_density?: string
          placement_interval_minutes?: number | null
          placement_mode?: string
          race_plan_id?: string | null
          reserve_percent?: number
          selected_user_product_ids?: string[]
          sodium_target_mg_per_hour?: number
          supply_assistance_waypoint_ids?: string[]
          supply_bag_waypoint_ids?: string[]
          supply_start_waypoint_ids?: string[]
          updated_at?: string
          water_share_percent?: number
        }
        Relationships: [
          {
            foreignKeyName: "nutrition_plans_outing_id_fkey"
            columns: ["outing_id"]
            isOneToOne: false
            referencedRelation: "outings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nutrition_plans_race_plan_id_fkey"
            columns: ["race_plan_id"]
            isOneToOne: false
            referencedRelation: "race_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      nutrition_products: {
        Row: {
          brand: string | null
          caffeine_mg: number
          calories_kcal: number | null
          carbs_g: number
          category: Database["public"]["Enums"]["nutrition_product_category"]
          created_at: string
          fat_g: number | null
          fiber_g: number | null
          glucose_fructose_ratio: string | null
          hydration_ml: number
          id: string
          image_url: string | null
          is_gluten_free: boolean | null
          is_organic: boolean | null
          is_vegan: boolean | null
          magnesium_mg: number | null
          name: string
          potassium_mg: number | null
          protein_g: number | null
          purchase_is_affiliate: boolean
          purchase_url: string | null
          search_key: string | null
          serving_label: string | null
          serving_quantity: number | null
          serving_unit: string | null
          sodium_mg: number
          source_url: string | null
          status: Database["public"]["Enums"]["nutrition_product_status"]
          tags: string[]
          texture: Database["public"]["Enums"]["nutrition_texture"] | null
          updated_at: string
          variant: string | null
          verified_at: string | null
        }
        Insert: {
          brand?: string | null
          caffeine_mg?: number
          calories_kcal?: number | null
          carbs_g?: number
          category: Database["public"]["Enums"]["nutrition_product_category"]
          created_at?: string
          fat_g?: number | null
          fiber_g?: number | null
          glucose_fructose_ratio?: string | null
          hydration_ml?: number
          id?: string
          image_url?: string | null
          is_gluten_free?: boolean | null
          is_organic?: boolean | null
          is_vegan?: boolean | null
          magnesium_mg?: number | null
          name: string
          potassium_mg?: number | null
          protein_g?: number | null
          purchase_is_affiliate?: boolean
          purchase_url?: string | null
          search_key?: string | null
          serving_label?: string | null
          serving_quantity?: number | null
          serving_unit?: string | null
          sodium_mg?: number
          source_url?: string | null
          status?: Database["public"]["Enums"]["nutrition_product_status"]
          tags?: string[]
          texture?: Database["public"]["Enums"]["nutrition_texture"] | null
          updated_at?: string
          variant?: string | null
          verified_at?: string | null
        }
        Update: {
          brand?: string | null
          caffeine_mg?: number
          calories_kcal?: number | null
          carbs_g?: number
          category?: Database["public"]["Enums"]["nutrition_product_category"]
          created_at?: string
          fat_g?: number | null
          fiber_g?: number | null
          glucose_fructose_ratio?: string | null
          hydration_ml?: number
          id?: string
          image_url?: string | null
          is_gluten_free?: boolean | null
          is_organic?: boolean | null
          is_vegan?: boolean | null
          magnesium_mg?: number | null
          name?: string
          potassium_mg?: number | null
          protein_g?: number | null
          purchase_is_affiliate?: boolean
          purchase_url?: string | null
          search_key?: string | null
          serving_label?: string | null
          serving_quantity?: number | null
          serving_unit?: string | null
          sodium_mg?: number
          source_url?: string | null
          status?: Database["public"]["Enums"]["nutrition_product_status"]
          tags?: string[]
          texture?: Database["public"]["Enums"]["nutrition_texture"] | null
          updated_at?: string
          variant?: string | null
          verified_at?: string | null
        }
        Relationships: []
      }
      nutrition_recalculations: {
        Row: {
          applied_at: string | null
          before_snapshot: Json
          created_at: string
          decided_at: string | null
          diff_payload: Json
          engine_config_version: string | null
          engine_version: string
          id: string
          input_hash: string | null
          nutrition_plan_id: string
          proposed_snapshot: Json
          source_condition_proposal_id: string | null
          status: Database["public"]["Enums"]["nutrition_recalculation_status"]
          trigger_reason: string
        }
        Insert: {
          applied_at?: string | null
          before_snapshot: Json
          created_at?: string
          decided_at?: string | null
          diff_payload?: Json
          engine_config_version?: string | null
          engine_version: string
          id?: string
          input_hash?: string | null
          nutrition_plan_id: string
          proposed_snapshot: Json
          source_condition_proposal_id?: string | null
          status?: Database["public"]["Enums"]["nutrition_recalculation_status"]
          trigger_reason: string
        }
        Update: {
          applied_at?: string | null
          before_snapshot?: Json
          created_at?: string
          decided_at?: string | null
          diff_payload?: Json
          engine_config_version?: string | null
          engine_version?: string
          id?: string
          input_hash?: string | null
          nutrition_plan_id?: string
          proposed_snapshot?: Json
          source_condition_proposal_id?: string | null
          status?: Database["public"]["Enums"]["nutrition_recalculation_status"]
          trigger_reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "nutrition_recalculations_nutrition_plan_id_fkey"
            columns: ["nutrition_plan_id"]
            isOneToOne: false
            referencedRelation: "nutrition_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nutrition_recalculations_source_condition_proposal_id_fkey"
            columns: ["source_condition_proposal_id"]
            isOneToOne: false
            referencedRelation: "condition_proposals"
            referencedColumns: ["id"]
          },
        ]
      }
      nutrition_waypoint_items: {
        Row: {
          action: Database["public"]["Enums"]["nutrition_action"]
          caffeine_mg: number
          carbs_g: number
          created_at: string
          estimated: boolean
          generic_label: string | null
          hydration_ml: number
          id: string
          is_customized: boolean
          nutrition_waypoint_id: string
          product_label_snapshot: string | null
          product_snapshot: Json
          quantity: number
          sodium_mg: number
          unit: string | null
          user_nutrition_product_id: string | null
        }
        Insert: {
          action: Database["public"]["Enums"]["nutrition_action"]
          caffeine_mg?: number
          carbs_g?: number
          created_at?: string
          estimated?: boolean
          generic_label?: string | null
          hydration_ml?: number
          id?: string
          is_customized?: boolean
          nutrition_waypoint_id: string
          product_label_snapshot?: string | null
          product_snapshot?: Json
          quantity?: number
          sodium_mg?: number
          unit?: string | null
          user_nutrition_product_id?: string | null
        }
        Update: {
          action?: Database["public"]["Enums"]["nutrition_action"]
          caffeine_mg?: number
          carbs_g?: number
          created_at?: string
          estimated?: boolean
          generic_label?: string | null
          hydration_ml?: number
          id?: string
          is_customized?: boolean
          nutrition_waypoint_id?: string
          product_label_snapshot?: string | null
          product_snapshot?: Json
          quantity?: number
          sodium_mg?: number
          unit?: string | null
          user_nutrition_product_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "nutrition_waypoint_items_nutrition_waypoint_id_fkey"
            columns: ["nutrition_waypoint_id"]
            isOneToOne: false
            referencedRelation: "nutrition_waypoints"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nutrition_waypoint_items_user_nutrition_product_id_fkey"
            columns: ["user_nutrition_product_id"]
            isOneToOne: false
            referencedRelation: "user_nutrition_products"
            referencedColumns: ["id"]
          },
        ]
      }
      nutrition_waypoints: {
        Row: {
          created_at: string
          distance_km: number | null
          elapsed_seconds: number
          id: string
          is_customized: boolean
          is_locked: boolean
          label: string
          latitude: number | null
          longitude: number | null
          nutrition_plan_id: string
          origin: Database["public"]["Enums"]["nutrition_waypoint_origin"]
          outing_waypoint_id: string | null
          plan_waypoint_id: string | null
          planned_at: string | null
          route_altitude_m: number | null
          sort_order: number
          stable_key: string
        }
        Insert: {
          created_at?: string
          distance_km?: number | null
          elapsed_seconds: number
          id?: string
          is_customized?: boolean
          is_locked?: boolean
          label: string
          latitude?: number | null
          longitude?: number | null
          nutrition_plan_id: string
          origin: Database["public"]["Enums"]["nutrition_waypoint_origin"]
          outing_waypoint_id?: string | null
          plan_waypoint_id?: string | null
          planned_at?: string | null
          route_altitude_m?: number | null
          sort_order: number
          stable_key: string
        }
        Update: {
          created_at?: string
          distance_km?: number | null
          elapsed_seconds?: number
          id?: string
          is_customized?: boolean
          is_locked?: boolean
          label?: string
          latitude?: number | null
          longitude?: number | null
          nutrition_plan_id?: string
          origin?: Database["public"]["Enums"]["nutrition_waypoint_origin"]
          outing_waypoint_id?: string | null
          plan_waypoint_id?: string | null
          planned_at?: string | null
          route_altitude_m?: number | null
          sort_order?: number
          stable_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "nutrition_waypoints_nutrition_plan_id_fkey"
            columns: ["nutrition_plan_id"]
            isOneToOne: false
            referencedRelation: "nutrition_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nutrition_waypoints_outing_waypoint_id_fkey"
            columns: ["outing_waypoint_id"]
            isOneToOne: false
            referencedRelation: "outing_waypoints"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nutrition_waypoints_plan_waypoint_id_fkey"
            columns: ["plan_waypoint_id"]
            isOneToOne: false
            referencedRelation: "plan_waypoints"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_adoption_snapshots: {
        Row: {
          activated_count: number
          assistance_count: number
          id: string
          invited_count: number
          metadata: Json
          nutrition_count: number
          plan_count: number
          race_id: string
          snapshot_at: string
        }
        Insert: {
          activated_count?: number
          assistance_count?: number
          id?: string
          invited_count?: number
          metadata?: Json
          nutrition_count?: number
          plan_count?: number
          race_id: string
          snapshot_at?: string
        }
        Update: {
          activated_count?: number
          assistance_count?: number
          id?: string
          invited_count?: number
          metadata?: Json
          nutrition_count?: number
          plan_count?: number
          race_id?: string
          snapshot_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_adoption_snapshots_race_id_fkey"
            columns: ["race_id"]
            isOneToOne: false
            referencedRelation: "races"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_invitations: {
        Row: {
          accepted_by_user_id: string | null
          activated_at: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by_user_id: string | null
          last_send_error: string | null
          organization_id: string
          revoked_at: string | null
          role: Database["public"]["Enums"]["organization_member_role"]
          send_attempts: number
          sent_at: string | null
          status: Database["public"]["Enums"]["invitation_status"]
          token_hash: string | null
          updated_at: string
        }
        Insert: {
          accepted_by_user_id?: string | null
          activated_at?: string | null
          created_at?: string
          email: string
          expires_at: string
          id?: string
          invited_by_user_id?: string | null
          last_send_error?: string | null
          organization_id: string
          revoked_at?: string | null
          role: Database["public"]["Enums"]["organization_member_role"]
          send_attempts?: number
          sent_at?: string | null
          status?: Database["public"]["Enums"]["invitation_status"]
          token_hash?: string | null
          updated_at?: string
        }
        Update: {
          accepted_by_user_id?: string | null
          activated_at?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by_user_id?: string | null
          last_send_error?: string | null
          organization_id?: string
          revoked_at?: string | null
          role?: Database["public"]["Enums"]["organization_member_role"]
          send_attempts?: number
          sent_at?: string | null
          status?: Database["public"]["Enums"]["invitation_status"]
          token_hash?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_invitations_accepted_by_user_id_fkey"
            columns: ["accepted_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_invitations_invited_by_user_id_fkey"
            columns: ["invited_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_invitations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_members: {
        Row: {
          created_at: string
          organization_id: string
          role: Database["public"]["Enums"]["organization_member_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          organization_id: string
          role?: Database["public"]["Enums"]["organization_member_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          organization_id?: string
          role?: Database["public"]["Enums"]["organization_member_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_members_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_referral_codes: {
        Row: {
          active: boolean
          code: string
          created_at: string
          edition_id: string
          id: string
          organization_id: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          edition_id: string
          id?: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          edition_id?: string
          id?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_referral_codes_edition_id_fkey"
            columns: ["edition_id"]
            isOneToOne: true
            referencedRelation: "editions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_referral_codes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          contact_email: string | null
          created_at: string
          deleted_at: string | null
          deleted_by_user_id: string | null
          id: string
          logo_url: string | null
          name: string
          slug: string
          status: Database["public"]["Enums"]["organization_status"]
          updated_at: string
          website_url: string | null
        }
        Insert: {
          contact_email?: string | null
          created_at?: string
          deleted_at?: string | null
          deleted_by_user_id?: string | null
          id?: string
          logo_url?: string | null
          name: string
          slug: string
          status?: Database["public"]["Enums"]["organization_status"]
          updated_at?: string
          website_url?: string | null
        }
        Update: {
          contact_email?: string | null
          created_at?: string
          deleted_at?: string | null
          deleted_by_user_id?: string | null
          id?: string
          logo_url?: string | null
          name?: string
          slug?: string
          status?: Database["public"]["Enums"]["organization_status"]
          updated_at?: string
          website_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "organizations_deleted_by_user_id_fkey"
            columns: ["deleted_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      organizer_briefs: {
        Row: {
          content: Json
          created_at: string
          created_by_run_id: string | null
          edition_id: string
          generated_at: string
          id: string
          period_label: string | null
          race_id: string | null
          revoked_at: string | null
          share_created_at: string | null
          share_created_by_user_id: string | null
          share_expires_at: string | null
          share_last_opened_on: string | null
          share_open_count: number
          share_token_hash: string | null
        }
        Insert: {
          content: Json
          created_at?: string
          created_by_run_id?: string | null
          edition_id: string
          generated_at?: string
          id?: string
          period_label?: string | null
          race_id?: string | null
          revoked_at?: string | null
          share_created_at?: string | null
          share_created_by_user_id?: string | null
          share_expires_at?: string | null
          share_last_opened_on?: string | null
          share_open_count?: number
          share_token_hash?: string | null
        }
        Update: {
          content?: Json
          created_at?: string
          created_by_run_id?: string | null
          edition_id?: string
          generated_at?: string
          id?: string
          period_label?: string | null
          race_id?: string | null
          revoked_at?: string | null
          share_created_at?: string | null
          share_created_by_user_id?: string | null
          share_expires_at?: string | null
          share_last_opened_on?: string | null
          share_open_count?: number
          share_token_hash?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "organizer_briefs_created_by_run_id_fkey"
            columns: ["created_by_run_id"]
            isOneToOne: false
            referencedRelation: "race_intelligence_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organizer_briefs_edition_id_fkey"
            columns: ["edition_id"]
            isOneToOne: false
            referencedRelation: "editions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organizer_briefs_race_id_fkey"
            columns: ["race_id"]
            isOneToOne: false
            referencedRelation: "races"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organizer_briefs_share_created_by_user_id_fkey"
            columns: ["share_created_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      outing_equipment: {
        Row: {
          created_at: string
          custom_label: string | null
          equipment_item_id: string | null
          id: string
          notes: string | null
          outing_id: string
          status: Database["public"]["Enums"]["equipment_status"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          custom_label?: string | null
          equipment_item_id?: string | null
          id?: string
          notes?: string | null
          outing_id: string
          status?: Database["public"]["Enums"]["equipment_status"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          custom_label?: string | null
          equipment_item_id?: string | null
          id?: string
          notes?: string | null
          outing_id?: string
          status?: Database["public"]["Enums"]["equipment_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "outing_equipment_equipment_item_id_fkey"
            columns: ["equipment_item_id"]
            isOneToOne: false
            referencedRelation: "equipment_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outing_equipment_outing_id_fkey"
            columns: ["outing_id"]
            isOneToOne: false
            referencedRelation: "outings"
            referencedColumns: ["id"]
          },
        ]
      }
      outing_feedback: {
        Row: {
          actual_duration_seconds: number | null
          ate_enough: string | null
          created_at: string
          digestion: string | null
          drank_enough: string | null
          equipment_feedback: string | null
          notes: string | null
          nutrition_feedback:
            | Database["public"]["Enums"]["nutrition_feedback"]
            | null
          outing_id: string
          overall_feeling: Database["public"]["Enums"]["overall_feeling"] | null
          proposed_race_changes: Json
          race_changes_applied_at: string | null
          strategy_ease: string | null
          updated_at: string
        }
        Insert: {
          actual_duration_seconds?: number | null
          ate_enough?: string | null
          created_at?: string
          digestion?: string | null
          drank_enough?: string | null
          equipment_feedback?: string | null
          notes?: string | null
          nutrition_feedback?:
            | Database["public"]["Enums"]["nutrition_feedback"]
            | null
          outing_id: string
          overall_feeling?:
            | Database["public"]["Enums"]["overall_feeling"]
            | null
          proposed_race_changes?: Json
          race_changes_applied_at?: string | null
          strategy_ease?: string | null
          updated_at?: string
        }
        Update: {
          actual_duration_seconds?: number | null
          ate_enough?: string | null
          created_at?: string
          digestion?: string | null
          drank_enough?: string | null
          equipment_feedback?: string | null
          notes?: string | null
          nutrition_feedback?:
            | Database["public"]["Enums"]["nutrition_feedback"]
            | null
          outing_id?: string
          overall_feeling?:
            | Database["public"]["Enums"]["overall_feeling"]
            | null
          proposed_race_changes?: Json
          race_changes_applied_at?: string | null
          strategy_ease?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "outing_feedback_outing_id_fkey"
            columns: ["outing_id"]
            isOneToOne: true
            referencedRelation: "outings"
            referencedColumns: ["id"]
          },
        ]
      }
      outing_waypoints: {
        Row: {
          altitude_m: number | null
          created_at: string
          distance_km: number
          id: string
          latitude: number | null
          longitude: number | null
          name: string
          outing_id: string
          planned_arrival_at: string | null
          planned_elapsed_seconds: number | null
          point_type: Database["public"]["Enums"]["outing_point_type"]
          sort_order: number
        }
        Insert: {
          altitude_m?: number | null
          created_at?: string
          distance_km: number
          id?: string
          latitude?: number | null
          longitude?: number | null
          name: string
          outing_id: string
          planned_arrival_at?: string | null
          planned_elapsed_seconds?: number | null
          point_type?: Database["public"]["Enums"]["outing_point_type"]
          sort_order: number
        }
        Update: {
          altitude_m?: number | null
          created_at?: string
          distance_km?: number
          id?: string
          latitude?: number | null
          longitude?: number | null
          name?: string
          outing_id?: string
          planned_arrival_at?: string | null
          planned_elapsed_seconds?: number | null
          point_type?: Database["public"]["Enums"]["outing_point_type"]
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "outing_waypoints_outing_id_fkey"
            columns: ["outing_id"]
            isOneToOne: false
            referencedRelation: "outings"
            referencedColumns: ["id"]
          },
        ]
      }
      outings: {
        Row: {
          created_at: string
          distance_km: number | null
          elevation_gain_m: number | null
          elevation_loss_m: number | null
          geometry: unknown
          gpx_storage_path: string | null
          id: string
          linked_participant_race_id: string | null
          manual_conditions: Json
          name: string
          planned_date: string | null
          planned_duration_seconds: number | null
          planned_start_datetime: string | null
          simplified_geometry: unknown
          status: Database["public"]["Enums"]["outing_status"]
          timezone: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          distance_km?: number | null
          elevation_gain_m?: number | null
          elevation_loss_m?: number | null
          geometry?: unknown
          gpx_storage_path?: string | null
          id?: string
          linked_participant_race_id?: string | null
          manual_conditions?: Json
          name: string
          planned_date?: string | null
          planned_duration_seconds?: number | null
          planned_start_datetime?: string | null
          simplified_geometry?: unknown
          status?: Database["public"]["Enums"]["outing_status"]
          timezone?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          distance_km?: number | null
          elevation_gain_m?: number | null
          elevation_loss_m?: number | null
          geometry?: unknown
          gpx_storage_path?: string | null
          id?: string
          linked_participant_race_id?: string | null
          manual_conditions?: Json
          name?: string
          planned_date?: string | null
          planned_duration_seconds?: number | null
          planned_start_datetime?: string | null
          simplified_geometry?: unknown
          status?: Database["public"]["Enums"]["outing_status"]
          timezone?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "outings_linked_participant_race_id_fkey"
            columns: ["linked_participant_race_id"]
            isOneToOne: false
            referencedRelation: "participant_races"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      participant_aid_notes: {
        Row: {
          id: string
          kinds: string[]
          note: string | null
          participant_race_id: string
          race_waypoint_id: string
          updated_at: string
        }
        Insert: {
          id?: string
          kinds?: string[]
          note?: string | null
          participant_race_id: string
          race_waypoint_id: string
          updated_at?: string
        }
        Update: {
          id?: string
          kinds?: string[]
          note?: string | null
          participant_race_id?: string
          race_waypoint_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "participant_aid_notes_participant_race_id_fkey"
            columns: ["participant_race_id"]
            isOneToOne: false
            referencedRelation: "participant_races"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "participant_aid_notes_race_waypoint_id_fkey"
            columns: ["race_waypoint_id"]
            isOneToOne: false
            referencedRelation: "race_waypoints"
            referencedColumns: ["id"]
          },
        ]
      }
      participant_change_impacts: {
        Row: {
          change_event_id: string
          created_at: string
          id: string
          impacted_module: string
          participant_race_id: string
          reviewed_at: string | null
          seen_at: string | null
          status: Database["public"]["Enums"]["change_impact_status"]
        }
        Insert: {
          change_event_id: string
          created_at?: string
          id?: string
          impacted_module: string
          participant_race_id: string
          reviewed_at?: string | null
          seen_at?: string | null
          status?: Database["public"]["Enums"]["change_impact_status"]
        }
        Update: {
          change_event_id?: string
          created_at?: string
          id?: string
          impacted_module?: string
          participant_race_id?: string
          reviewed_at?: string | null
          seen_at?: string | null
          status?: Database["public"]["Enums"]["change_impact_status"]
        }
        Relationships: [
          {
            foreignKeyName: "participant_change_impacts_change_event_id_fkey"
            columns: ["change_event_id"]
            isOneToOne: false
            referencedRelation: "race_change_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "participant_change_impacts_participant_race_id_fkey"
            columns: ["participant_race_id"]
            isOneToOne: false
            referencedRelation: "participant_races"
            referencedColumns: ["id"]
          },
        ]
      }
      participant_equipment: {
        Row: {
          created_at: string
          custom_label: string | null
          equipment_item_id: string | null
          id: string
          notes: string | null
          origin: Database["public"]["Enums"]["equipment_origin"]
          participant_race_id: string
          race_fact_id: string | null
          source_requirement_id: string | null
          status: Database["public"]["Enums"]["equipment_status"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          custom_label?: string | null
          equipment_item_id?: string | null
          id?: string
          notes?: string | null
          origin?: Database["public"]["Enums"]["equipment_origin"]
          participant_race_id: string
          race_fact_id?: string | null
          source_requirement_id?: string | null
          status?: Database["public"]["Enums"]["equipment_status"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          custom_label?: string | null
          equipment_item_id?: string | null
          id?: string
          notes?: string | null
          origin?: Database["public"]["Enums"]["equipment_origin"]
          participant_race_id?: string
          race_fact_id?: string | null
          source_requirement_id?: string | null
          status?: Database["public"]["Enums"]["equipment_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "participant_equipment_equipment_item_id_fkey"
            columns: ["equipment_item_id"]
            isOneToOne: false
            referencedRelation: "equipment_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "participant_equipment_participant_race_id_fkey"
            columns: ["participant_race_id"]
            isOneToOne: false
            referencedRelation: "participant_races"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "participant_equipment_race_fact_id_fkey"
            columns: ["race_fact_id"]
            isOneToOne: false
            referencedRelation: "race_facts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "participant_equipment_source_requirement_id_fkey"
            columns: ["source_requirement_id"]
            isOneToOne: false
            referencedRelation: "race_equipment_requirements"
            referencedColumns: ["id"]
          },
        ]
      }
      participant_import_rows: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          import_id: string
          mapped_data: Json | null
          participant_race_id: string | null
          raw_data: Json
          row_number: number
          status: Database["public"]["Enums"]["import_row_status"]
        }
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          import_id: string
          mapped_data?: Json | null
          participant_race_id?: string | null
          raw_data: Json
          row_number: number
          status?: Database["public"]["Enums"]["import_row_status"]
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          import_id?: string
          mapped_data?: Json | null
          participant_race_id?: string | null
          raw_data?: Json
          row_number?: number
          status?: Database["public"]["Enums"]["import_row_status"]
        }
        Relationships: [
          {
            foreignKeyName: "participant_import_rows_import_id_fkey"
            columns: ["import_id"]
            isOneToOne: false
            referencedRelation: "participant_imports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "participant_import_rows_participant_race_id_fkey"
            columns: ["participant_race_id"]
            isOneToOne: false
            referencedRelation: "participant_races"
            referencedColumns: ["id"]
          },
        ]
      }
      participant_imports: {
        Row: {
          created_at: string
          created_by_user_id: string | null
          edition_id: string
          id: string
          mapping: Json
          organization_id: string
          status: Database["public"]["Enums"]["import_status"]
          storage_path: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by_user_id?: string | null
          edition_id: string
          id?: string
          mapping?: Json
          organization_id: string
          status?: Database["public"]["Enums"]["import_status"]
          storage_path?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by_user_id?: string | null
          edition_id?: string
          id?: string
          mapping?: Json
          organization_id?: string
          status?: Database["public"]["Enums"]["import_status"]
          storage_path?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "participant_imports_created_by_user_id_fkey"
            columns: ["created_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "participant_imports_edition_id_fkey"
            columns: ["edition_id"]
            isOneToOne: false
            referencedRelation: "editions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "participant_imports_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      participant_invitations: {
        Row: {
          accepted_by_user_id: string | null
          activated_at: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by_user_id: string | null
          last_send_error: string | null
          opened_at: string | null
          participant_race_id: string
          reminder: boolean
          revoked_at: string | null
          send_attempts: number
          sent_at: string | null
          status: Database["public"]["Enums"]["invitation_status"]
          token_hash: string | null
          updated_at: string
        }
        Insert: {
          accepted_by_user_id?: string | null
          activated_at?: string | null
          created_at?: string
          email: string
          expires_at: string
          id?: string
          invited_by_user_id?: string | null
          last_send_error?: string | null
          opened_at?: string | null
          participant_race_id: string
          reminder?: boolean
          revoked_at?: string | null
          send_attempts?: number
          sent_at?: string | null
          status?: Database["public"]["Enums"]["invitation_status"]
          token_hash?: string | null
          updated_at?: string
        }
        Update: {
          accepted_by_user_id?: string | null
          activated_at?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by_user_id?: string | null
          last_send_error?: string | null
          opened_at?: string | null
          participant_race_id?: string
          reminder?: boolean
          revoked_at?: string | null
          send_attempts?: number
          sent_at?: string | null
          status?: Database["public"]["Enums"]["invitation_status"]
          token_hash?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "participant_invitations_accepted_by_user_id_fkey"
            columns: ["accepted_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "participant_invitations_invited_by_user_id_fkey"
            columns: ["invited_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "participant_invitations_participant_race_id_fkey"
            columns: ["participant_race_id"]
            isOneToOne: false
            referencedRelation: "participant_races"
            referencedColumns: ["id"]
          },
        ]
      }
      participant_race_settings: {
        Row: {
          assistance_status: Database["public"]["Enums"]["assistance_status"]
          notifications_enabled: boolean
          nutrition_enabled: boolean
          nutrition_waypoints_visible: boolean
          participant_race_id: string
          repere_visible: boolean
          target_duration_seconds: number | null
          updated_at: string
        }
        Insert: {
          assistance_status?: Database["public"]["Enums"]["assistance_status"]
          notifications_enabled?: boolean
          nutrition_enabled?: boolean
          nutrition_waypoints_visible?: boolean
          participant_race_id: string
          repere_visible?: boolean
          target_duration_seconds?: number | null
          updated_at?: string
        }
        Update: {
          assistance_status?: Database["public"]["Enums"]["assistance_status"]
          notifications_enabled?: boolean
          nutrition_enabled?: boolean
          nutrition_waypoints_visible?: boolean
          participant_race_id?: string
          repere_visible?: boolean
          target_duration_seconds?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "participant_race_settings_participant_race_id_fkey"
            columns: ["participant_race_id"]
            isOneToOne: true
            referencedRelation: "participant_races"
            referencedColumns: ["id"]
          },
        ]
      }
      participant_races: {
        Row: {
          bib_number: string | null
          bib_set_manually: boolean
          created_at: string
          declared_wave_name: string | null
          external_registration_id: string | null
          first_name_snapshot: string | null
          id: string
          invite_email: string | null
          joined_at: string | null
          last_name_snapshot: string | null
          personal_start_datetime: string | null
          preparation_state: Database["public"]["Enums"]["preparation_state"]
          race_id: string
          referral_code_id: string | null
          registered_on: string | null
          registration_source: Database["public"]["Enums"]["registration_source"]
          start_wave_id: string | null
          status: Database["public"]["Enums"]["participant_race_status"]
          updated_at: string
          user_id: string | null
          wave_set_manually: boolean
        }
        Insert: {
          bib_number?: string | null
          bib_set_manually?: boolean
          created_at?: string
          declared_wave_name?: string | null
          external_registration_id?: string | null
          first_name_snapshot?: string | null
          id?: string
          invite_email?: string | null
          joined_at?: string | null
          last_name_snapshot?: string | null
          personal_start_datetime?: string | null
          preparation_state?: Database["public"]["Enums"]["preparation_state"]
          race_id: string
          referral_code_id?: string | null
          registered_on?: string | null
          registration_source?: Database["public"]["Enums"]["registration_source"]
          start_wave_id?: string | null
          status?: Database["public"]["Enums"]["participant_race_status"]
          updated_at?: string
          user_id?: string | null
          wave_set_manually?: boolean
        }
        Update: {
          bib_number?: string | null
          bib_set_manually?: boolean
          created_at?: string
          declared_wave_name?: string | null
          external_registration_id?: string | null
          first_name_snapshot?: string | null
          id?: string
          invite_email?: string | null
          joined_at?: string | null
          last_name_snapshot?: string | null
          personal_start_datetime?: string | null
          preparation_state?: Database["public"]["Enums"]["preparation_state"]
          race_id?: string
          referral_code_id?: string | null
          registered_on?: string | null
          registration_source?: Database["public"]["Enums"]["registration_source"]
          start_wave_id?: string | null
          status?: Database["public"]["Enums"]["participant_race_status"]
          updated_at?: string
          user_id?: string | null
          wave_set_manually?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "participant_races_race_id_fkey"
            columns: ["race_id"]
            isOneToOne: false
            referencedRelation: "races"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "participant_races_referral_code_id_fkey"
            columns: ["referral_code_id"]
            isOneToOne: false
            referencedRelation: "organization_referral_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "participant_races_start_wave_id_fkey"
            columns: ["start_wave_id"]
            isOneToOne: false
            referencedRelation: "race_start_waves"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "participant_races_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      participant_start_changes: {
        Row: {
          created_at: string
          id: string
          new_start_at: string
          new_wave_name: string | null
          notice_attempts: number
          notice_error: string | null
          notice_sent_at: string | null
          notice_status: string
          participant_race_id: string
          previous_start_at: string
          previous_wave_name: string | null
          seen_at: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          new_start_at: string
          new_wave_name?: string | null
          notice_attempts?: number
          notice_error?: string | null
          notice_sent_at?: string | null
          notice_status?: string
          participant_race_id: string
          previous_start_at: string
          previous_wave_name?: string | null
          seen_at?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          new_start_at?: string
          new_wave_name?: string | null
          notice_attempts?: number
          notice_error?: string | null
          notice_sent_at?: string | null
          notice_status?: string
          participant_race_id?: string
          previous_start_at?: string
          previous_wave_name?: string | null
          seen_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "participant_start_changes_participant_race_id_fkey"
            columns: ["participant_race_id"]
            isOneToOne: false
            referencedRelation: "participant_races"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_sale_lines: {
        Row: {
          conflict_at: string | null
          created_at: string
          edition_id: string
          entitlement_id: string | null
          external_reference: string
          granted_at: string | null
          id: string
          import_id: string | null
          organization_id: string
          participant_race_id: string | null
          status: string
          updated_at: string
        }
        Insert: {
          conflict_at?: string | null
          created_at?: string
          edition_id: string
          entitlement_id?: string | null
          external_reference: string
          granted_at?: string | null
          id?: string
          import_id?: string | null
          organization_id: string
          participant_race_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          conflict_at?: string | null
          created_at?: string
          edition_id?: string
          entitlement_id?: string | null
          external_reference?: string
          granted_at?: string | null
          id?: string
          import_id?: string | null
          organization_id?: string
          participant_race_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_sale_lines_edition_id_fkey"
            columns: ["edition_id"]
            isOneToOne: false
            referencedRelation: "editions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_sale_lines_entitlement_id_fkey"
            columns: ["entitlement_id"]
            isOneToOne: false
            referencedRelation: "entitlements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_sale_lines_import_id_fkey"
            columns: ["import_id"]
            isOneToOne: false
            referencedRelation: "participant_imports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_sale_lines_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_sale_lines_participant_race_id_fkey"
            columns: ["participant_race_id"]
            isOneToOne: false
            referencedRelation: "participant_races"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_cutoff_statuses: {
        Row: {
          calculated_at: string
          id: string
          margin_seconds: number
          plan_waypoint_id: string
          race_cutoff_id: string
          race_plan_id: string
          status: Database["public"]["Enums"]["cutoff_margin_status"]
        }
        Insert: {
          calculated_at?: string
          id?: string
          margin_seconds: number
          plan_waypoint_id: string
          race_cutoff_id: string
          race_plan_id: string
          status: Database["public"]["Enums"]["cutoff_margin_status"]
        }
        Update: {
          calculated_at?: string
          id?: string
          margin_seconds?: number
          plan_waypoint_id?: string
          race_cutoff_id?: string
          race_plan_id?: string
          status?: Database["public"]["Enums"]["cutoff_margin_status"]
        }
        Relationships: [
          {
            foreignKeyName: "plan_cutoff_statuses_plan_waypoint_id_fkey"
            columns: ["plan_waypoint_id"]
            isOneToOne: false
            referencedRelation: "plan_waypoints"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plan_cutoff_statuses_race_cutoff_id_fkey"
            columns: ["race_cutoff_id"]
            isOneToOne: false
            referencedRelation: "race_cutoffs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plan_cutoff_statuses_race_plan_id_fkey"
            columns: ["race_plan_id"]
            isOneToOne: false
            referencedRelation: "race_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_segments: {
        Row: {
          id: string
          initial_duration_seconds: number
          manual_override: boolean
          planned_duration_seconds: number
          race_plan_id: string
          race_segment_id: string
          sort_order: number
        }
        Insert: {
          id?: string
          initial_duration_seconds: number
          manual_override?: boolean
          planned_duration_seconds: number
          race_plan_id: string
          race_segment_id: string
          sort_order: number
        }
        Update: {
          id?: string
          initial_duration_seconds?: number
          manual_override?: boolean
          planned_duration_seconds?: number
          race_plan_id?: string
          race_segment_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "plan_segments_race_plan_id_fkey"
            columns: ["race_plan_id"]
            isOneToOne: false
            referencedRelation: "race_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plan_segments_race_segment_id_fkey"
            columns: ["race_segment_id"]
            isOneToOne: false
            referencedRelation: "race_segments"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_version_dependencies: {
        Row: {
          created_at: string
          dependency_key: string | null
          dependency_type: Database["public"]["Enums"]["plan_dependency_type"]
          id: string
          race_fact_version_id: string
          race_plan_id: string
        }
        Insert: {
          created_at?: string
          dependency_key?: string | null
          dependency_type: Database["public"]["Enums"]["plan_dependency_type"]
          id?: string
          race_fact_version_id: string
          race_plan_id: string
        }
        Update: {
          created_at?: string
          dependency_key?: string | null
          dependency_type?: Database["public"]["Enums"]["plan_dependency_type"]
          id?: string
          race_fact_version_id?: string
          race_plan_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "plan_version_dependencies_race_fact_version_id_fkey"
            columns: ["race_fact_version_id"]
            isOneToOne: false
            referencedRelation: "race_fact_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plan_version_dependencies_race_plan_id_fkey"
            columns: ["race_plan_id"]
            isOneToOne: false
            referencedRelation: "race_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_waypoints: {
        Row: {
          id: string
          is_locked: boolean
          locked_elapsed_seconds: number | null
          manual_note: string | null
          planned_arrival_at: string | null
          planned_elapsed_seconds: number
          race_plan_id: string
          race_waypoint_id: string
          sort_order: number
          stop_duration_seconds: number
          stop_origin: Database["public"]["Enums"]["plan_stop_origin"]
        }
        Insert: {
          id?: string
          is_locked?: boolean
          locked_elapsed_seconds?: number | null
          manual_note?: string | null
          planned_arrival_at?: string | null
          planned_elapsed_seconds: number
          race_plan_id: string
          race_waypoint_id: string
          sort_order: number
          stop_duration_seconds?: number
          stop_origin?: Database["public"]["Enums"]["plan_stop_origin"]
        }
        Update: {
          id?: string
          is_locked?: boolean
          locked_elapsed_seconds?: number | null
          manual_note?: string | null
          planned_arrival_at?: string | null
          planned_elapsed_seconds?: number
          race_plan_id?: string
          race_waypoint_id?: string
          sort_order?: number
          stop_duration_seconds?: number
          stop_origin?: Database["public"]["Enums"]["plan_stop_origin"]
        }
        Relationships: [
          {
            foreignKeyName: "plan_waypoints_race_plan_id_fkey"
            columns: ["race_plan_id"]
            isOneToOne: false
            referencedRelation: "race_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plan_waypoints_race_waypoint_id_fkey"
            columns: ["race_waypoint_id"]
            isOneToOne: false
            referencedRelation: "race_waypoints"
            referencedColumns: ["id"]
          },
        ]
      }
      pluka_answer_sources: {
        Row: {
          citation_order: number
          created_at: string
          fact_version_id: string | null
          id: string
          message_id: string
          personal_source: string | null
          race_plan_id: string | null
          relevance_score: number | null
          source_chunk_id: string | null
          source_id: string | null
          source_snapshot_id: string | null
          weather_forecast_point_id: string | null
          weather_run_id: string | null
        }
        Insert: {
          citation_order?: number
          created_at?: string
          fact_version_id?: string | null
          id?: string
          message_id: string
          personal_source?: string | null
          race_plan_id?: string | null
          relevance_score?: number | null
          source_chunk_id?: string | null
          source_id?: string | null
          source_snapshot_id?: string | null
          weather_forecast_point_id?: string | null
          weather_run_id?: string | null
        }
        Update: {
          citation_order?: number
          created_at?: string
          fact_version_id?: string | null
          id?: string
          message_id?: string
          personal_source?: string | null
          race_plan_id?: string | null
          relevance_score?: number | null
          source_chunk_id?: string | null
          source_id?: string | null
          source_snapshot_id?: string | null
          weather_forecast_point_id?: string | null
          weather_run_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pluka_answer_sources_fact_version_id_fkey"
            columns: ["fact_version_id"]
            isOneToOne: false
            referencedRelation: "race_fact_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pluka_answer_sources_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "pluka_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pluka_answer_sources_race_plan_id_fkey"
            columns: ["race_plan_id"]
            isOneToOne: false
            referencedRelation: "race_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pluka_answer_sources_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pluka_answer_sources_source_snapshot_id_fkey"
            columns: ["source_snapshot_id"]
            isOneToOne: false
            referencedRelation: "source_snapshots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pluka_answer_sources_weather_forecast_point_id_fkey"
            columns: ["weather_forecast_point_id"]
            isOneToOne: false
            referencedRelation: "weather_forecast_points"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pluka_answer_sources_weather_run_id_fkey"
            columns: ["weather_run_id"]
            isOneToOne: false
            referencedRelation: "weather_forecast_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      pluka_conversations: {
        Row: {
          created_at: string
          id: string
          outing_id: string | null
          participant_race_id: string | null
          title: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          outing_id?: string | null
          participant_race_id?: string | null
          title?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          outing_id?: string | null
          participant_race_id?: string | null
          title?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pluka_conversations_outing_id_fkey"
            columns: ["outing_id"]
            isOneToOne: false
            referencedRelation: "outings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pluka_conversations_participant_race_id_fkey"
            columns: ["participant_race_id"]
            isOneToOne: false
            referencedRelation: "participant_races"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pluka_conversations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      pluka_messages: {
        Row: {
          ai_model: string | null
          answer_status: string | null
          content: string
          conversation_id: string
          created_at: string
          id: string
          input_tokens: number | null
          normalized_question: string | null
          output_tokens: number | null
          prompt_version: string | null
          reply_to_message_id: string | null
          role: Database["public"]["Enums"]["message_role"]
          theme: string | null
        }
        Insert: {
          ai_model?: string | null
          answer_status?: string | null
          content: string
          conversation_id: string
          created_at?: string
          id?: string
          input_tokens?: number | null
          normalized_question?: string | null
          output_tokens?: number | null
          prompt_version?: string | null
          reply_to_message_id?: string | null
          role: Database["public"]["Enums"]["message_role"]
          theme?: string | null
        }
        Update: {
          ai_model?: string | null
          answer_status?: string | null
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          input_tokens?: number | null
          normalized_question?: string | null
          output_tokens?: number | null
          prompt_version?: string | null
          reply_to_message_id?: string | null
          role?: Database["public"]["Enums"]["message_role"]
          theme?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pluka_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "pluka_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pluka_messages_reply_to_message_id_fkey"
            columns: ["reply_to_message_id"]
            isOneToOne: false
            referencedRelation: "pluka_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      post_race_review_publications: {
        Row: {
          community_thread_id: string | null
          created_at: string
          id: string
          is_published: boolean
          linked_segment_id: string | null
          linked_waypoint_id: string | null
          published_actual_duration_seconds: number | null
          published_advice_text: string | null
          published_at: string | null
          published_author_name: string | null
          published_change_text: string | null
          published_overall_feeling:
            | Database["public"]["Enums"]["overall_feeling"]
            | null
          published_plan_accuracy:
            | Database["public"]["Enums"]["plan_accuracy"]
            | null
          published_result_status:
            | Database["public"]["Enums"]["result_status"]
            | null
          review_id: string
          show_finish_time: boolean
          show_first_name: boolean
        }
        Insert: {
          community_thread_id?: string | null
          created_at?: string
          id?: string
          is_published?: boolean
          linked_segment_id?: string | null
          linked_waypoint_id?: string | null
          published_actual_duration_seconds?: number | null
          published_advice_text?: string | null
          published_at?: string | null
          published_author_name?: string | null
          published_change_text?: string | null
          published_overall_feeling?:
            | Database["public"]["Enums"]["overall_feeling"]
            | null
          published_plan_accuracy?:
            | Database["public"]["Enums"]["plan_accuracy"]
            | null
          published_result_status?:
            | Database["public"]["Enums"]["result_status"]
            | null
          review_id: string
          show_finish_time?: boolean
          show_first_name?: boolean
        }
        Update: {
          community_thread_id?: string | null
          created_at?: string
          id?: string
          is_published?: boolean
          linked_segment_id?: string | null
          linked_waypoint_id?: string | null
          published_actual_duration_seconds?: number | null
          published_advice_text?: string | null
          published_at?: string | null
          published_author_name?: string | null
          published_change_text?: string | null
          published_overall_feeling?:
            | Database["public"]["Enums"]["overall_feeling"]
            | null
          published_plan_accuracy?:
            | Database["public"]["Enums"]["plan_accuracy"]
            | null
          published_result_status?:
            | Database["public"]["Enums"]["result_status"]
            | null
          review_id?: string
          show_finish_time?: boolean
          show_first_name?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "post_race_review_publications_community_thread_id_fkey"
            columns: ["community_thread_id"]
            isOneToOne: false
            referencedRelation: "community_threads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_race_review_publications_linked_segment_id_fkey"
            columns: ["linked_segment_id"]
            isOneToOne: false
            referencedRelation: "race_segments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_race_review_publications_linked_waypoint_id_fkey"
            columns: ["linked_waypoint_id"]
            isOneToOne: false
            referencedRelation: "race_waypoints"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_race_review_publications_review_id_fkey"
            columns: ["review_id"]
            isOneToOne: true
            referencedRelation: "post_race_reviews"
            referencedColumns: ["id"]
          },
        ]
      }
      post_race_reviews: {
        Row: {
          actual_duration_seconds: number | null
          assistance_feedback:
            | Database["public"]["Enums"]["feedback_rating"]
            | null
          change_text: string | null
          created_at: string
          equipment_feedback: string | null
          helped_most: string[]
          id: string
          nutrition_feedback:
            | Database["public"]["Enums"]["nutrition_feedback"]
            | null
          overall_feeling: Database["public"]["Enums"]["overall_feeling"] | null
          participant_race_id: string
          plan_accuracy: Database["public"]["Enums"]["plan_accuracy"] | null
          pluka_feedback: string | null
          pluka_feedback_at: string | null
          pluka_help: Database["public"]["Enums"]["pluka_help_level"] | null
          pluka_improve_areas: string[]
          private_note: string | null
          repeat_same_text: string | null
          result_status: Database["public"]["Enums"]["result_status"]
          updated_at: string
        }
        Insert: {
          actual_duration_seconds?: number | null
          assistance_feedback?:
            | Database["public"]["Enums"]["feedback_rating"]
            | null
          change_text?: string | null
          created_at?: string
          equipment_feedback?: string | null
          helped_most?: string[]
          id?: string
          nutrition_feedback?:
            | Database["public"]["Enums"]["nutrition_feedback"]
            | null
          overall_feeling?:
            | Database["public"]["Enums"]["overall_feeling"]
            | null
          participant_race_id: string
          plan_accuracy?: Database["public"]["Enums"]["plan_accuracy"] | null
          pluka_feedback?: string | null
          pluka_feedback_at?: string | null
          pluka_help?: Database["public"]["Enums"]["pluka_help_level"] | null
          pluka_improve_areas?: string[]
          private_note?: string | null
          repeat_same_text?: string | null
          result_status: Database["public"]["Enums"]["result_status"]
          updated_at?: string
        }
        Update: {
          actual_duration_seconds?: number | null
          assistance_feedback?:
            | Database["public"]["Enums"]["feedback_rating"]
            | null
          change_text?: string | null
          created_at?: string
          equipment_feedback?: string | null
          helped_most?: string[]
          id?: string
          nutrition_feedback?:
            | Database["public"]["Enums"]["nutrition_feedback"]
            | null
          overall_feeling?:
            | Database["public"]["Enums"]["overall_feeling"]
            | null
          participant_race_id?: string
          plan_accuracy?: Database["public"]["Enums"]["plan_accuracy"] | null
          pluka_feedback?: string | null
          pluka_feedback_at?: string | null
          pluka_help?: Database["public"]["Enums"]["pluka_help_level"] | null
          pluka_improve_areas?: string[]
          private_note?: string | null
          repeat_same_text?: string | null
          result_status?: Database["public"]["Enums"]["result_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_race_reviews_participant_race_id_fkey"
            columns: ["participant_race_id"]
            isOneToOne: true
            referencedRelation: "participant_races"
            referencedColumns: ["id"]
          },
        ]
      }
      purchases: {
        Row: {
          amount_minor: number | null
          channel: string
          created_at: string
          currency: string | null
          entitlement_id: string | null
          id: string
          metadata: Json
          organization_id: string | null
          paid_at: string | null
          participant_race_id: string | null
          product_key: string
          provider: string
          provider_checkout_reference: string | null
          provider_customer_reference: string | null
          provider_payment_reference: string | null
          referral_code_id: string | null
          refunded_at: string | null
          status: Database["public"]["Enums"]["purchase_status"]
          updated_at: string
          user_id: string
        }
        Insert: {
          amount_minor?: number | null
          channel?: string
          created_at?: string
          currency?: string | null
          entitlement_id?: string | null
          id?: string
          metadata?: Json
          organization_id?: string | null
          paid_at?: string | null
          participant_race_id?: string | null
          product_key: string
          provider: string
          provider_checkout_reference?: string | null
          provider_customer_reference?: string | null
          provider_payment_reference?: string | null
          referral_code_id?: string | null
          refunded_at?: string | null
          status?: Database["public"]["Enums"]["purchase_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_minor?: number | null
          channel?: string
          created_at?: string
          currency?: string | null
          entitlement_id?: string | null
          id?: string
          metadata?: Json
          organization_id?: string | null
          paid_at?: string | null
          participant_race_id?: string | null
          product_key?: string
          provider?: string
          provider_checkout_reference?: string | null
          provider_customer_reference?: string | null
          provider_payment_reference?: string | null
          referral_code_id?: string | null
          refunded_at?: string | null
          status?: Database["public"]["Enums"]["purchase_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchases_entitlement_id_fkey"
            columns: ["entitlement_id"]
            isOneToOne: false
            referencedRelation: "entitlements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchases_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchases_participant_race_id_fkey"
            columns: ["participant_race_id"]
            isOneToOne: false
            referencedRelation: "participant_races"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchases_referral_code_id_fkey"
            columns: ["referral_code_id"]
            isOneToOne: false
            referencedRelation: "organization_referral_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchases_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      question_insight_snapshots: {
        Row: {
          generated_at: string
          id: string
          kind: string
          normalized_question: string | null
          official_answer_available: boolean
          official_answer_fact_id: string | null
          participant_count: number
          race_id: string
          theme: string
          window_end: string
          window_start: string
        }
        Insert: {
          generated_at?: string
          id?: string
          kind?: string
          normalized_question?: string | null
          official_answer_available?: boolean
          official_answer_fact_id?: string | null
          participant_count: number
          race_id: string
          theme: string
          window_end: string
          window_start: string
        }
        Update: {
          generated_at?: string
          id?: string
          kind?: string
          normalized_question?: string | null
          official_answer_available?: boolean
          official_answer_fact_id?: string | null
          participant_count?: number
          race_id?: string
          theme?: string
          window_end?: string
          window_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "question_insight_snapshots_official_answer_fact_id_fkey"
            columns: ["official_answer_fact_id"]
            isOneToOne: false
            referencedRelation: "race_facts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "question_insight_snapshots_race_id_fkey"
            columns: ["race_id"]
            isOneToOne: false
            referencedRelation: "races"
            referencedColumns: ["id"]
          },
        ]
      }
      race_aid_station_items: {
        Row: {
          availability_notes: string | null
          created_at: string
          estimated_portion_label: string | null
          fact_id: string | null
          id: string
          kind: string
          label: string
          nutrition_product_id: string | null
          race_waypoint_id: string
          sort_order: number
        }
        Insert: {
          availability_notes?: string | null
          created_at?: string
          estimated_portion_label?: string | null
          fact_id?: string | null
          id?: string
          kind?: string
          label: string
          nutrition_product_id?: string | null
          race_waypoint_id: string
          sort_order?: number
        }
        Update: {
          availability_notes?: string | null
          created_at?: string
          estimated_portion_label?: string | null
          fact_id?: string | null
          id?: string
          kind?: string
          label?: string
          nutrition_product_id?: string | null
          race_waypoint_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "race_aid_station_items_fact_id_fkey"
            columns: ["fact_id"]
            isOneToOne: false
            referencedRelation: "race_facts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_aid_station_items_nutrition_product_id_fkey"
            columns: ["nutrition_product_id"]
            isOneToOne: false
            referencedRelation: "nutrition_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_aid_station_items_race_waypoint_id_fkey"
            columns: ["race_waypoint_id"]
            isOneToOne: false
            referencedRelation: "race_waypoints"
            referencedColumns: ["id"]
          },
        ]
      }
      race_assistance_rules: {
        Row: {
          access_notes: string | null
          allowed: boolean
          fact_id: string | null
          id: string
          parking_notes: string | null
          race_id: string
          race_waypoint_id: string | null
          zone_description: string | null
        }
        Insert: {
          access_notes?: string | null
          allowed: boolean
          fact_id?: string | null
          id?: string
          parking_notes?: string | null
          race_id: string
          race_waypoint_id?: string | null
          zone_description?: string | null
        }
        Update: {
          access_notes?: string | null
          allowed?: boolean
          fact_id?: string | null
          id?: string
          parking_notes?: string | null
          race_id?: string
          race_waypoint_id?: string | null
          zone_description?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "race_assistance_rules_fact_id_fkey"
            columns: ["fact_id"]
            isOneToOne: false
            referencedRelation: "race_facts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_assistance_rules_race_id_fkey"
            columns: ["race_id"]
            isOneToOne: false
            referencedRelation: "races"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_assistance_rules_race_waypoint_id_fkey"
            columns: ["race_waypoint_id"]
            isOneToOne: false
            referencedRelation: "race_waypoints"
            referencedColumns: ["id"]
          },
        ]
      }
      race_assistants: {
        Row: {
          created_at: string
          email: string | null
          first_name: string
          id: string
          last_name: string | null
          participant_race_id: string
          phone: string | null
          status: Database["public"]["Enums"]["assistant_status"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          email?: string | null
          first_name: string
          id?: string
          last_name?: string | null
          participant_race_id: string
          phone?: string | null
          status?: Database["public"]["Enums"]["assistant_status"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string | null
          first_name?: string
          id?: string
          last_name?: string | null
          participant_race_id?: string
          phone?: string | null
          status?: Database["public"]["Enums"]["assistant_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "race_assistants_participant_race_id_fkey"
            columns: ["participant_race_id"]
            isOneToOne: false
            referencedRelation: "participant_races"
            referencedColumns: ["id"]
          },
        ]
      }
      race_catalogue_entries: {
        Row: {
          city: string | null
          country_code: string | null
          created_at: string
          created_by: string | null
          event_id: string | null
          id: string
          import_label: string | null
          name: string
          search_key: string | null
          usual_month: number | null
          website_url: string | null
        }
        Insert: {
          city?: string | null
          country_code?: string | null
          created_at?: string
          created_by?: string | null
          event_id?: string | null
          id?: string
          import_label?: string | null
          name: string
          search_key?: string | null
          usual_month?: number | null
          website_url?: string | null
        }
        Update: {
          city?: string | null
          country_code?: string | null
          created_at?: string
          created_by?: string | null
          event_id?: string | null
          id?: string
          import_label?: string | null
          name?: string
          search_key?: string | null
          usual_month?: number | null
          website_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "race_catalogue_entries_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      race_change_events: {
        Row: {
          change_kind: string
          created_at: string
          fact_id: string
          from_version_id: string | null
          id: string
          published_at: string
          published_by_organization_id: string | null
          published_by_user_id: string | null
          race_id: string
          severity: Database["public"]["Enums"]["change_severity"]
          summary: string | null
          title: string
          to_version_id: string | null
        }
        Insert: {
          change_kind?: string
          created_at?: string
          fact_id: string
          from_version_id?: string | null
          id?: string
          published_at?: string
          published_by_organization_id?: string | null
          published_by_user_id?: string | null
          race_id: string
          severity?: Database["public"]["Enums"]["change_severity"]
          summary?: string | null
          title: string
          to_version_id?: string | null
        }
        Update: {
          change_kind?: string
          created_at?: string
          fact_id?: string
          from_version_id?: string | null
          id?: string
          published_at?: string
          published_by_organization_id?: string | null
          published_by_user_id?: string | null
          race_id?: string
          severity?: Database["public"]["Enums"]["change_severity"]
          summary?: string | null
          title?: string
          to_version_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "race_change_events_fact_id_fkey"
            columns: ["fact_id"]
            isOneToOne: false
            referencedRelation: "race_facts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_change_events_from_version_id_fkey"
            columns: ["from_version_id"]
            isOneToOne: false
            referencedRelation: "race_fact_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_change_events_published_by_organization_id_fkey"
            columns: ["published_by_organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_change_events_published_by_user_id_fkey"
            columns: ["published_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_change_events_race_id_fkey"
            columns: ["race_id"]
            isOneToOne: false
            referencedRelation: "races"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_change_events_to_version_id_fkey"
            columns: ["to_version_id"]
            isOneToOne: false
            referencedRelation: "race_fact_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      race_course_geometries: {
        Row: {
          elevation_gain_m: number | null
          elevation_loss_m: number | null
          geometry: unknown
          id: string
          length_m: number | null
          point_count: number
          preprocessed_at: string | null
          preprocessing_issue: string | null
          preprocessing_status: Database["public"]["Enums"]["course_preprocessing_status"]
          preprocessing_warnings: Json
          processed_at: string
          processor_version: string
          race_id: string
          simplified_geometry: unknown
          source_snapshot_id: string | null
          version_number: number
        }
        Insert: {
          elevation_gain_m?: number | null
          elevation_loss_m?: number | null
          geometry: unknown
          id?: string
          length_m?: number | null
          point_count: number
          preprocessed_at?: string | null
          preprocessing_issue?: string | null
          preprocessing_status?: Database["public"]["Enums"]["course_preprocessing_status"]
          preprocessing_warnings?: Json
          processed_at?: string
          processor_version: string
          race_id: string
          simplified_geometry?: unknown
          source_snapshot_id?: string | null
          version_number?: number
        }
        Update: {
          elevation_gain_m?: number | null
          elevation_loss_m?: number | null
          geometry?: unknown
          id?: string
          length_m?: number | null
          point_count?: number
          preprocessed_at?: string | null
          preprocessing_issue?: string | null
          preprocessing_status?: Database["public"]["Enums"]["course_preprocessing_status"]
          preprocessing_warnings?: Json
          processed_at?: string
          processor_version?: string
          race_id?: string
          simplified_geometry?: unknown
          source_snapshot_id?: string | null
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "race_course_geometries_race_id_fkey"
            columns: ["race_id"]
            isOneToOne: false
            referencedRelation: "races"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_course_geometries_source_snapshot_id_fkey"
            columns: ["source_snapshot_id"]
            isOneToOne: false
            referencedRelation: "source_snapshots"
            referencedColumns: ["id"]
          },
        ]
      }
      race_course_micro_segments: {
        Row: {
          course_geometry_id: string
          created_at: string
          distance_m: number
          elevation_delta_m: number
          elevation_gain_m: number
          elevation_loss_m: number
          id: string
          model_grade: number
          preprocessing_version: string
          progress: number
          race_id: string
          race_segment_id: string
          raw_grade: number
          sort_order: number
          technicality: string | null
        }
        Insert: {
          course_geometry_id: string
          created_at?: string
          distance_m: number
          elevation_delta_m: number
          elevation_gain_m: number
          elevation_loss_m: number
          id?: string
          model_grade: number
          preprocessing_version: string
          progress: number
          race_id: string
          race_segment_id: string
          raw_grade: number
          sort_order: number
          technicality?: string | null
        }
        Update: {
          course_geometry_id?: string
          created_at?: string
          distance_m?: number
          elevation_delta_m?: number
          elevation_gain_m?: number
          elevation_loss_m?: number
          id?: string
          model_grade?: number
          preprocessing_version?: string
          progress?: number
          race_id?: string
          race_segment_id?: string
          raw_grade?: number
          sort_order?: number
          technicality?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "race_course_micro_segments_course_geometry_id_fkey"
            columns: ["course_geometry_id"]
            isOneToOne: false
            referencedRelation: "race_course_geometries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_course_micro_segments_race_id_fkey"
            columns: ["race_id"]
            isOneToOne: false
            referencedRelation: "races"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_course_micro_segments_race_segment_id_fkey"
            columns: ["race_segment_id"]
            isOneToOne: false
            referencedRelation: "race_segments"
            referencedColumns: ["id"]
          },
        ]
      }
      race_cutoffs: {
        Row: {
          basis: Database["public"]["Enums"]["cutoff_basis"]
          cutoff_datetime: string
          cutoff_type: Database["public"]["Enums"]["cutoff_type"]
          description: string | null
          fact_id: string | null
          id: string
          race_id: string
          race_waypoint_id: string
        }
        Insert: {
          basis?: Database["public"]["Enums"]["cutoff_basis"]
          cutoff_datetime: string
          cutoff_type?: Database["public"]["Enums"]["cutoff_type"]
          description?: string | null
          fact_id?: string | null
          id?: string
          race_id: string
          race_waypoint_id: string
        }
        Update: {
          basis?: Database["public"]["Enums"]["cutoff_basis"]
          cutoff_datetime?: string
          cutoff_type?: Database["public"]["Enums"]["cutoff_type"]
          description?: string | null
          fact_id?: string | null
          id?: string
          race_id?: string
          race_waypoint_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "race_cutoffs_fact_id_fkey"
            columns: ["fact_id"]
            isOneToOne: false
            referencedRelation: "race_facts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_cutoffs_race_id_fkey"
            columns: ["race_id"]
            isOneToOne: false
            referencedRelation: "races"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_cutoffs_race_waypoint_id_fkey"
            columns: ["race_waypoint_id"]
            isOneToOne: false
            referencedRelation: "race_waypoints"
            referencedColumns: ["id"]
          },
        ]
      }
      race_equipment_requirements: {
        Row: {
          condition_text: string | null
          description: string | null
          equipment_item_id: string
          fact_id: string | null
          id: string
          race_id: string
          requirement_type: Database["public"]["Enums"]["requirement_type"]
        }
        Insert: {
          condition_text?: string | null
          description?: string | null
          equipment_item_id: string
          fact_id?: string | null
          id?: string
          race_id: string
          requirement_type: Database["public"]["Enums"]["requirement_type"]
        }
        Update: {
          condition_text?: string | null
          description?: string | null
          equipment_item_id?: string
          fact_id?: string | null
          id?: string
          race_id?: string
          requirement_type?: Database["public"]["Enums"]["requirement_type"]
        }
        Relationships: [
          {
            foreignKeyName: "race_equipment_requirements_equipment_item_id_fkey"
            columns: ["equipment_item_id"]
            isOneToOne: false
            referencedRelation: "equipment_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_equipment_requirements_fact_id_fkey"
            columns: ["fact_id"]
            isOneToOne: false
            referencedRelation: "race_facts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_equipment_requirements_race_id_fkey"
            columns: ["race_id"]
            isOneToOne: false
            referencedRelation: "races"
            referencedColumns: ["id"]
          },
        ]
      }
      race_fact_versions: {
        Row: {
          created_at: string
          created_by_user_id: string | null
          fact_id: string
          id: string
          published_at: string | null
          published_by_user_id: string | null
          supersedes_version_id: string | null
          trust_level: Database["public"]["Enums"]["trust_level"]
          unit: string | null
          validated_at: string | null
          validated_by_organization_id: string | null
          validated_by_user_id: string | null
          value_json: Json | null
          value_number: number | null
          value_text: string | null
          version_number: number
          workflow_status: Database["public"]["Enums"]["fact_workflow_status"]
        }
        Insert: {
          created_at?: string
          created_by_user_id?: string | null
          fact_id: string
          id?: string
          published_at?: string | null
          published_by_user_id?: string | null
          supersedes_version_id?: string | null
          trust_level?: Database["public"]["Enums"]["trust_level"]
          unit?: string | null
          validated_at?: string | null
          validated_by_organization_id?: string | null
          validated_by_user_id?: string | null
          value_json?: Json | null
          value_number?: number | null
          value_text?: string | null
          version_number: number
          workflow_status?: Database["public"]["Enums"]["fact_workflow_status"]
        }
        Update: {
          created_at?: string
          created_by_user_id?: string | null
          fact_id?: string
          id?: string
          published_at?: string | null
          published_by_user_id?: string | null
          supersedes_version_id?: string | null
          trust_level?: Database["public"]["Enums"]["trust_level"]
          unit?: string | null
          validated_at?: string | null
          validated_by_organization_id?: string | null
          validated_by_user_id?: string | null
          value_json?: Json | null
          value_number?: number | null
          value_text?: string | null
          version_number?: number
          workflow_status?: Database["public"]["Enums"]["fact_workflow_status"]
        }
        Relationships: [
          {
            foreignKeyName: "race_fact_versions_created_by_user_id_fkey"
            columns: ["created_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_fact_versions_fact_id_fkey"
            columns: ["fact_id"]
            isOneToOne: false
            referencedRelation: "race_facts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_fact_versions_published_by_user_id_fkey"
            columns: ["published_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_fact_versions_supersedes_version_id_fkey"
            columns: ["supersedes_version_id"]
            isOneToOne: false
            referencedRelation: "race_fact_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_fact_versions_validated_by_organization_id_fkey"
            columns: ["validated_by_organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_fact_versions_validated_by_user_id_fkey"
            columns: ["validated_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      race_facts: {
        Row: {
          archived_at: string | null
          category: Database["public"]["Enums"]["fact_category"]
          created_at: string
          current_version_id: string | null
          fact_key: string
          id: string
          race_id: string
        }
        Insert: {
          archived_at?: string | null
          category: Database["public"]["Enums"]["fact_category"]
          created_at?: string
          current_version_id?: string | null
          fact_key: string
          id?: string
          race_id: string
        }
        Update: {
          archived_at?: string | null
          category?: Database["public"]["Enums"]["fact_category"]
          created_at?: string
          current_version_id?: string | null
          fact_key?: string
          id?: string
          race_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_race_facts_current_version"
            columns: ["current_version_id"]
            isOneToOne: false
            referencedRelation: "race_fact_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_facts_race_id_fkey"
            columns: ["race_id"]
            isOneToOne: false
            referencedRelation: "races"
            referencedColumns: ["id"]
          },
        ]
      }
      race_intelligence_cutoff_summaries: {
        Row: {
          created_at: string
          id: string
          margin_buckets: Json
          participant_count: number
          race_cutoff_id: string
          run_id: string
          sensitivity: Database["public"]["Enums"]["sensitivity_label"]
          wave_breakdown: Json
        }
        Insert: {
          created_at?: string
          id?: string
          margin_buckets?: Json
          participant_count: number
          race_cutoff_id: string
          run_id: string
          sensitivity?: Database["public"]["Enums"]["sensitivity_label"]
          wave_breakdown?: Json
        }
        Update: {
          created_at?: string
          id?: string
          margin_buckets?: Json
          participant_count?: number
          race_cutoff_id?: string
          run_id?: string
          sensitivity?: Database["public"]["Enums"]["sensitivity_label"]
          wave_breakdown?: Json
        }
        Relationships: [
          {
            foreignKeyName: "race_intelligence_cutoff_summaries_race_cutoff_id_fkey"
            columns: ["race_cutoff_id"]
            isOneToOne: false
            referencedRelation: "race_cutoffs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_intelligence_cutoff_summaries_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "race_intelligence_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      race_intelligence_runs: {
        Row: {
          algorithm_version: string | null
          calibration_version: string | null
          completed_at: string | null
          config_version: string | null
          coverage_label: Database["public"]["Enums"]["coverage_label"] | null
          coverage_pct: number | null
          created_at: string
          failure_code: string | null
          flow_summaries: Json
          generic_estimate_count: number | null
          id: string
          input_hash: string | null
          input_snapshot: Json
          issues: Json
          mode: Database["public"]["Enums"]["race_intelligence_mode"]
          observations: Json
          participant_count: number | null
          peloton: Json | null
          pluka_plan_count: number | null
          primary_performance_provider:
            | Database["public"]["Enums"]["enrichment_provider"]
            | null
          race_id: string
          readiness: Json
          started_at: string | null
          status: Database["public"]["Enums"]["race_intelligence_status"]
          usable_signal_count: number | null
        }
        Insert: {
          algorithm_version?: string | null
          calibration_version?: string | null
          completed_at?: string | null
          config_version?: string | null
          coverage_label?: Database["public"]["Enums"]["coverage_label"] | null
          coverage_pct?: number | null
          created_at?: string
          failure_code?: string | null
          flow_summaries?: Json
          generic_estimate_count?: number | null
          id?: string
          input_hash?: string | null
          input_snapshot?: Json
          issues?: Json
          mode?: Database["public"]["Enums"]["race_intelligence_mode"]
          observations?: Json
          participant_count?: number | null
          peloton?: Json | null
          pluka_plan_count?: number | null
          primary_performance_provider?:
            | Database["public"]["Enums"]["enrichment_provider"]
            | null
          race_id: string
          readiness?: Json
          started_at?: string | null
          status?: Database["public"]["Enums"]["race_intelligence_status"]
          usable_signal_count?: number | null
        }
        Update: {
          algorithm_version?: string | null
          calibration_version?: string | null
          completed_at?: string | null
          config_version?: string | null
          coverage_label?: Database["public"]["Enums"]["coverage_label"] | null
          coverage_pct?: number | null
          created_at?: string
          failure_code?: string | null
          flow_summaries?: Json
          generic_estimate_count?: number | null
          id?: string
          input_hash?: string | null
          input_snapshot?: Json
          issues?: Json
          mode?: Database["public"]["Enums"]["race_intelligence_mode"]
          observations?: Json
          participant_count?: number | null
          peloton?: Json | null
          pluka_plan_count?: number | null
          primary_performance_provider?:
            | Database["public"]["Enums"]["enrichment_provider"]
            | null
          race_id?: string
          readiness?: Json
          started_at?: string | null
          status?: Database["public"]["Enums"]["race_intelligence_status"]
          usable_signal_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "race_intelligence_runs_race_id_fkey"
            columns: ["race_id"]
            isOneToOne: false
            referencedRelation: "races"
            referencedColumns: ["id"]
          },
        ]
      }
      race_intelligence_wave_summaries: {
        Row: {
          coverage_pct: number | null
          dispersion_label:
            | Database["public"]["Enums"]["dispersion_label"]
            | null
          id: string
          metrics: Json
          participant_count: number
          run_id: string
          start_wave_id: string
        }
        Insert: {
          coverage_pct?: number | null
          dispersion_label?:
            | Database["public"]["Enums"]["dispersion_label"]
            | null
          id?: string
          metrics?: Json
          participant_count: number
          run_id: string
          start_wave_id: string
        }
        Update: {
          coverage_pct?: number | null
          dispersion_label?:
            | Database["public"]["Enums"]["dispersion_label"]
            | null
          id?: string
          metrics?: Json
          participant_count?: number
          run_id?: string
          start_wave_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "race_intelligence_wave_summaries_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "race_intelligence_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_intelligence_wave_summaries_start_wave_id_fkey"
            columns: ["start_wave_id"]
            isOneToOne: false
            referencedRelation: "race_start_waves"
            referencedColumns: ["id"]
          },
        ]
      }
      race_intelligence_waypoint_flows: {
        Row: {
          bucket_minutes: number
          coverage_pct: number | null
          created_at: string
          expected_count: number
          id: string
          lower_estimate: number | null
          modeled_count: number | null
          race_waypoint_id: string
          run_id: string
          time_bucket_start: string
          upper_estimate: number | null
          wave_breakdown: Json
        }
        Insert: {
          bucket_minutes?: number
          coverage_pct?: number | null
          created_at?: string
          expected_count: number
          id?: string
          lower_estimate?: number | null
          modeled_count?: number | null
          race_waypoint_id: string
          run_id: string
          time_bucket_start: string
          upper_estimate?: number | null
          wave_breakdown?: Json
        }
        Update: {
          bucket_minutes?: number
          coverage_pct?: number | null
          created_at?: string
          expected_count?: number
          id?: string
          lower_estimate?: number | null
          modeled_count?: number | null
          race_waypoint_id?: string
          run_id?: string
          time_bucket_start?: string
          upper_estimate?: number | null
          wave_breakdown?: Json
        }
        Relationships: [
          {
            foreignKeyName: "race_intelligence_waypoint_flows_race_waypoint_id_fkey"
            columns: ["race_waypoint_id"]
            isOneToOne: false
            referencedRelation: "race_waypoints"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_intelligence_waypoint_flows_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "race_intelligence_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      race_intelligence_weather_exposures: {
        Row: {
          condition_type: Database["public"]["Enums"]["detected_condition_type"]
          coverage_pct: number | null
          created_at: string
          end_datetime: string
          expected_exposed_count: number | null
          expected_exposed_pct: number
          id: string
          lower_exposed_count: number | null
          modeled_participant_count: number | null
          provider: string | null
          provider_updated_at: string | null
          race_segment_id: string | null
          race_waypoint_id: string | null
          run_id: string
          start_datetime: string
          upper_exposed_count: number | null
          wave_breakdown: Json
          weather_summary: Json
        }
        Insert: {
          condition_type: Database["public"]["Enums"]["detected_condition_type"]
          coverage_pct?: number | null
          created_at?: string
          end_datetime: string
          expected_exposed_count?: number | null
          expected_exposed_pct: number
          id?: string
          lower_exposed_count?: number | null
          modeled_participant_count?: number | null
          provider?: string | null
          provider_updated_at?: string | null
          race_segment_id?: string | null
          race_waypoint_id?: string | null
          run_id: string
          start_datetime: string
          upper_exposed_count?: number | null
          wave_breakdown?: Json
          weather_summary?: Json
        }
        Update: {
          condition_type?: Database["public"]["Enums"]["detected_condition_type"]
          coverage_pct?: number | null
          created_at?: string
          end_datetime?: string
          expected_exposed_count?: number | null
          expected_exposed_pct?: number
          id?: string
          lower_exposed_count?: number | null
          modeled_participant_count?: number | null
          provider?: string | null
          provider_updated_at?: string | null
          race_segment_id?: string | null
          race_waypoint_id?: string | null
          run_id?: string
          start_datetime?: string
          upper_exposed_count?: number | null
          wave_breakdown?: Json
          weather_summary?: Json
        }
        Relationships: [
          {
            foreignKeyName: "race_intelligence_weather_exposures_race_segment_id_fkey"
            columns: ["race_segment_id"]
            isOneToOne: false
            referencedRelation: "race_segments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_intelligence_weather_exposures_race_waypoint_id_fkey"
            columns: ["race_waypoint_id"]
            isOneToOne: false
            referencedRelation: "race_waypoints"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_intelligence_weather_exposures_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "race_intelligence_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      race_notices: {
        Row: {
          archived_at: string | null
          body: string
          created_at: string
          effective_from: string | null
          effective_until: string | null
          id: string
          linked_fact_version_id: string | null
          notice_type: Database["public"]["Enums"]["notice_type"]
          published_at: string
          published_by_organization_id: string | null
          published_by_user_id: string | null
          race_id: string
          severity: Database["public"]["Enums"]["notice_severity"]
          title: string
          trust_level: Database["public"]["Enums"]["trust_level"]
        }
        Insert: {
          archived_at?: string | null
          body: string
          created_at?: string
          effective_from?: string | null
          effective_until?: string | null
          id?: string
          linked_fact_version_id?: string | null
          notice_type: Database["public"]["Enums"]["notice_type"]
          published_at?: string
          published_by_organization_id?: string | null
          published_by_user_id?: string | null
          race_id: string
          severity?: Database["public"]["Enums"]["notice_severity"]
          title: string
          trust_level?: Database["public"]["Enums"]["trust_level"]
        }
        Update: {
          archived_at?: string | null
          body?: string
          created_at?: string
          effective_from?: string | null
          effective_until?: string | null
          id?: string
          linked_fact_version_id?: string | null
          notice_type?: Database["public"]["Enums"]["notice_type"]
          published_at?: string
          published_by_organization_id?: string | null
          published_by_user_id?: string | null
          race_id?: string
          severity?: Database["public"]["Enums"]["notice_severity"]
          title?: string
          trust_level?: Database["public"]["Enums"]["trust_level"]
        }
        Relationships: [
          {
            foreignKeyName: "race_notices_linked_fact_version_id_fkey"
            columns: ["linked_fact_version_id"]
            isOneToOne: false
            referencedRelation: "race_fact_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_notices_published_by_organization_id_fkey"
            columns: ["published_by_organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_notices_published_by_user_id_fkey"
            columns: ["published_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_notices_race_id_fkey"
            columns: ["race_id"]
            isOneToOne: false
            referencedRelation: "races"
            referencedColumns: ["id"]
          },
        ]
      }
      race_plans: {
        Row: {
          engine_version: string
          generated_at: string
          id: string
          initial_target_duration_seconds: number
          input_hash: string | null
          input_snapshot: Json
          participant_race_id: string
          planned_finish_datetime: string | null
          status: Database["public"]["Enums"]["plan_status"]
          target_duration_seconds: number
          updated_at: string
          version: number
        }
        Insert: {
          engine_version: string
          generated_at?: string
          id?: string
          initial_target_duration_seconds: number
          input_hash?: string | null
          input_snapshot?: Json
          participant_race_id: string
          planned_finish_datetime?: string | null
          status?: Database["public"]["Enums"]["plan_status"]
          target_duration_seconds: number
          updated_at?: string
          version: number
        }
        Update: {
          engine_version?: string
          generated_at?: string
          id?: string
          initial_target_duration_seconds?: number
          input_hash?: string | null
          input_snapshot?: Json
          participant_race_id?: string
          planned_finish_datetime?: string | null
          status?: Database["public"]["Enums"]["plan_status"]
          target_duration_seconds?: number
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "race_plans_participant_race_id_fkey"
            columns: ["participant_race_id"]
            isOneToOne: false
            referencedRelation: "participant_races"
            referencedColumns: ["id"]
          },
        ]
      }
      race_requests: {
        Row: {
          catalogue_entry_id: string | null
          created_at: string
          event_id: string | null
          id: string
          requested_month: string | null
          requested_name: string | null
          requested_website: string | null
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          catalogue_entry_id?: string | null
          created_at?: string
          event_id?: string | null
          id?: string
          requested_month?: string | null
          requested_name?: string | null
          requested_website?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          catalogue_entry_id?: string | null
          created_at?: string
          event_id?: string | null
          id?: string
          requested_month?: string | null
          requested_name?: string | null
          requested_website?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "race_requests_catalogue_entry_id_fkey"
            columns: ["catalogue_entry_id"]
            isOneToOne: false
            referencedRelation: "race_catalogue_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_requests_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      race_segments: {
        Row: {
          average_grade_pct: number | null
          distance_km: number
          elevation_gain_m: number | null
          elevation_loss_m: number | null
          from_waypoint_id: string
          id: string
          max_altitude_m: number | null
          min_altitude_m: number | null
          race_id: string
          segment_type: Database["public"]["Enums"]["segment_type"]
          sort_order: number
          technicality_level: number | null
          to_waypoint_id: string
        }
        Insert: {
          average_grade_pct?: number | null
          distance_km: number
          elevation_gain_m?: number | null
          elevation_loss_m?: number | null
          from_waypoint_id: string
          id?: string
          max_altitude_m?: number | null
          min_altitude_m?: number | null
          race_id: string
          segment_type?: Database["public"]["Enums"]["segment_type"]
          sort_order: number
          technicality_level?: number | null
          to_waypoint_id: string
        }
        Update: {
          average_grade_pct?: number | null
          distance_km?: number
          elevation_gain_m?: number | null
          elevation_loss_m?: number | null
          from_waypoint_id?: string
          id?: string
          max_altitude_m?: number | null
          min_altitude_m?: number | null
          race_id?: string
          segment_type?: Database["public"]["Enums"]["segment_type"]
          sort_order?: number
          technicality_level?: number | null
          to_waypoint_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "race_segments_from_waypoint_id_fkey"
            columns: ["from_waypoint_id"]
            isOneToOne: false
            referencedRelation: "race_waypoints"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_segments_race_id_fkey"
            columns: ["race_id"]
            isOneToOne: false
            referencedRelation: "races"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_segments_to_waypoint_id_fkey"
            columns: ["to_waypoint_id"]
            isOneToOne: false
            referencedRelation: "race_waypoints"
            referencedColumns: ["id"]
          },
        ]
      }
      race_start_waves: {
        Row: {
          fact_id: string | null
          id: string
          max_participants: number | null
          name: string
          race_id: string
          sort_order: number
          start_datetime: string
        }
        Insert: {
          fact_id?: string | null
          id?: string
          max_participants?: number | null
          name: string
          race_id: string
          sort_order?: number
          start_datetime: string
        }
        Update: {
          fact_id?: string | null
          id?: string
          max_participants?: number | null
          name?: string
          race_id?: string
          sort_order?: number
          start_datetime?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_race_start_waves_fact"
            columns: ["fact_id"]
            isOneToOne: false
            referencedRelation: "race_facts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_start_waves_race_id_fkey"
            columns: ["race_id"]
            isOneToOne: false
            referencedRelation: "races"
            referencedColumns: ["id"]
          },
        ]
      }
      race_status_transitions: {
        Row: {
          actor_user_id: string | null
          created_at: string
          from_status: Database["public"]["Enums"]["race_status"]
          id: string
          race_id: string
          to_status: Database["public"]["Enums"]["race_status"]
        }
        Insert: {
          actor_user_id?: string | null
          created_at?: string
          from_status: Database["public"]["Enums"]["race_status"]
          id?: string
          race_id: string
          to_status: Database["public"]["Enums"]["race_status"]
        }
        Update: {
          actor_user_id?: string | null
          created_at?: string
          from_status?: Database["public"]["Enums"]["race_status"]
          id?: string
          race_id?: string
          to_status?: Database["public"]["Enums"]["race_status"]
        }
        Relationships: [
          {
            foreignKeyName: "race_status_transitions_actor_user_id_fkey"
            columns: ["actor_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_status_transitions_race_id_fkey"
            columns: ["race_id"]
            isOneToOne: false
            referencedRelation: "races"
            referencedColumns: ["id"]
          },
        ]
      }
      race_waypoints: {
        Row: {
          altitude_m: number | null
          assistance_allowed: boolean
          created_at: string
          distance_km: number
          drop_bag_allowed: boolean
          elevation_gain_cumulative_m: number | null
          elevation_loss_cumulative_m: number | null
          fact_id: string | null
          gpx_offset_m: number | null
          id: string
          latitude: number | null
          longitude: number | null
          name: string
          race_id: string
          sort_order: number
          updated_at: string
          waypoint_type: Database["public"]["Enums"]["waypoint_type"]
        }
        Insert: {
          altitude_m?: number | null
          assistance_allowed?: boolean
          created_at?: string
          distance_km: number
          drop_bag_allowed?: boolean
          elevation_gain_cumulative_m?: number | null
          elevation_loss_cumulative_m?: number | null
          fact_id?: string | null
          gpx_offset_m?: number | null
          id?: string
          latitude?: number | null
          longitude?: number | null
          name: string
          race_id: string
          sort_order: number
          updated_at?: string
          waypoint_type: Database["public"]["Enums"]["waypoint_type"]
        }
        Update: {
          altitude_m?: number | null
          assistance_allowed?: boolean
          created_at?: string
          distance_km?: number
          drop_bag_allowed?: boolean
          elevation_gain_cumulative_m?: number | null
          elevation_loss_cumulative_m?: number | null
          fact_id?: string | null
          gpx_offset_m?: number | null
          id?: string
          latitude?: number | null
          longitude?: number | null
          name?: string
          race_id?: string
          sort_order?: number
          updated_at?: string
          waypoint_type?: Database["public"]["Enums"]["waypoint_type"]
        }
        Relationships: [
          {
            foreignKeyName: "fk_race_waypoints_fact"
            columns: ["fact_id"]
            isOneToOne: false
            referencedRelation: "race_facts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "race_waypoints_race_id_fkey"
            columns: ["race_id"]
            isOneToOne: false
            referencedRelation: "races"
            referencedColumns: ["id"]
          },
        ]
      }
      races: {
        Row: {
          bib_count: number | null
          created_at: string
          current_course_geometry_id: string | null
          cutoff_datetime: string | null
          description: string | null
          distance_km: number
          edition_id: string
          elevation_gain_m: number | null
          elevation_loss_m: number | null
          finish_location_name: string | null
          gpx_source_id: string | null
          id: string
          name: string
          price_label: string | null
          public_visibility: Database["public"]["Enums"]["race_visibility"]
          registration_url: string | null
          slug: string
          start_datetime: string
          start_location_name: string | null
          status: Database["public"]["Enums"]["race_status"]
          timezone: string
          updated_at: string
        }
        Insert: {
          bib_count?: number | null
          created_at?: string
          current_course_geometry_id?: string | null
          cutoff_datetime?: string | null
          description?: string | null
          distance_km: number
          edition_id: string
          elevation_gain_m?: number | null
          elevation_loss_m?: number | null
          finish_location_name?: string | null
          gpx_source_id?: string | null
          id?: string
          name: string
          price_label?: string | null
          public_visibility?: Database["public"]["Enums"]["race_visibility"]
          registration_url?: string | null
          slug: string
          start_datetime: string
          start_location_name?: string | null
          status?: Database["public"]["Enums"]["race_status"]
          timezone?: string
          updated_at?: string
        }
        Update: {
          bib_count?: number | null
          created_at?: string
          current_course_geometry_id?: string | null
          cutoff_datetime?: string | null
          description?: string | null
          distance_km?: number
          edition_id?: string
          elevation_gain_m?: number | null
          elevation_loss_m?: number | null
          finish_location_name?: string | null
          gpx_source_id?: string | null
          id?: string
          name?: string
          price_label?: string | null
          public_visibility?: Database["public"]["Enums"]["race_visibility"]
          registration_url?: string | null
          slug?: string
          start_datetime?: string
          start_location_name?: string | null
          status?: Database["public"]["Enums"]["race_status"]
          timezone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "races_current_course_geometry_id_fkey"
            columns: ["current_course_geometry_id"]
            isOneToOne: false
            referencedRelation: "race_course_geometries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "races_edition_id_fkey"
            columns: ["edition_id"]
            isOneToOne: false
            referencedRelation: "editions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "races_gpx_source_id_fkey"
            columns: ["gpx_source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
        ]
      }
      repere_calibration_pairs: {
        Row: {
          course_date: string
          course_distance_km: number
          course_duration_seconds: number
          course_elevation_gain_m: number
          created_at: string
          id: string
          reference_date: string
          reference_distance_km: number
          reference_duration_seconds: number
          reference_elevation_gain_m: number
          user_id: string
        }
        Insert: {
          course_date: string
          course_distance_km: number
          course_duration_seconds: number
          course_elevation_gain_m: number
          created_at?: string
          id?: string
          reference_date: string
          reference_distance_km: number
          reference_duration_seconds: number
          reference_elevation_gain_m: number
          user_id: string
        }
        Update: {
          course_date?: string
          course_distance_km?: number
          course_duration_seconds?: number
          course_elevation_gain_m?: number
          created_at?: string
          id?: string
          reference_date?: string
          reference_distance_km?: number
          reference_duration_seconds?: number
          reference_elevation_gain_m?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "repere_calibration_pairs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      repere_estimates: {
        Row: {
          central_seconds: number | null
          config_version: string
          created_at: string
          high_seconds: number | null
          id: string
          input: Json
          low_seconds: number | null
          outcome: string
          participant_race_id: string
          reference_kind: string
        }
        Insert: {
          central_seconds?: number | null
          config_version: string
          created_at?: string
          high_seconds?: number | null
          id?: string
          input: Json
          low_seconds?: number | null
          outcome: string
          participant_race_id: string
          reference_kind: string
        }
        Update: {
          central_seconds?: number | null
          config_version?: string
          created_at?: string
          high_seconds?: number | null
          id?: string
          input?: Json
          low_seconds?: number | null
          outcome?: string
          participant_race_id?: string
          reference_kind?: string
        }
        Relationships: [
          {
            foreignKeyName: "repere_estimates_participant_race_id_fkey"
            columns: ["participant_race_id"]
            isOneToOne: false
            referencedRelation: "participant_races"
            referencedColumns: ["id"]
          },
        ]
      }
      source_race_scopes: {
        Row: {
          race_id: string
          source_id: string
        }
        Insert: {
          race_id: string
          source_id: string
        }
        Update: {
          race_id?: string
          source_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "source_race_scopes_race_id_fkey"
            columns: ["race_id"]
            isOneToOne: false
            referencedRelation: "races"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "source_race_scopes_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
        ]
      }
      source_snapshots: {
        Row: {
          content_hash: string
          content_type: string | null
          final_url: string | null
          http_status: number | null
          id: string
          metadata: Json
          retrieved_at: string
          size_bytes: number | null
          snapshot_storage_path: string | null
          source_id: string
          version_number: number
        }
        Insert: {
          content_hash: string
          content_type?: string | null
          final_url?: string | null
          http_status?: number | null
          id?: string
          metadata?: Json
          retrieved_at?: string
          size_bytes?: number | null
          snapshot_storage_path?: string | null
          source_id: string
          version_number: number
        }
        Update: {
          content_hash?: string
          content_type?: string | null
          final_url?: string | null
          http_status?: number | null
          id?: string
          metadata?: Json
          retrieved_at?: string
          size_bytes?: number | null
          snapshot_storage_path?: string | null
          source_id?: string
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "source_snapshots_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "sources"
            referencedColumns: ["id"]
          },
        ]
      }
      sources: {
        Row: {
          created_at: string
          created_by_user_id: string | null
          current_snapshot_id: string | null
          declared_published_at: string | null
          edition_id: string
          id: string
          imported_at: string
          organization_id: string | null
          public_download_at: string | null
          public_download_by_user_id: string | null
          source_type: Database["public"]["Enums"]["source_type"]
          status: Database["public"]["Enums"]["source_status"]
          storage_path: string | null
          title: string
          updated_at: string
          url: string | null
        }
        Insert: {
          created_at?: string
          created_by_user_id?: string | null
          current_snapshot_id?: string | null
          declared_published_at?: string | null
          edition_id: string
          id?: string
          imported_at?: string
          organization_id?: string | null
          public_download_at?: string | null
          public_download_by_user_id?: string | null
          source_type: Database["public"]["Enums"]["source_type"]
          status?: Database["public"]["Enums"]["source_status"]
          storage_path?: string | null
          title: string
          updated_at?: string
          url?: string | null
        }
        Update: {
          created_at?: string
          created_by_user_id?: string | null
          current_snapshot_id?: string | null
          declared_published_at?: string | null
          edition_id?: string
          id?: string
          imported_at?: string
          organization_id?: string | null
          public_download_at?: string | null
          public_download_by_user_id?: string | null
          source_type?: Database["public"]["Enums"]["source_type"]
          status?: Database["public"]["Enums"]["source_status"]
          storage_path?: string | null
          title?: string
          updated_at?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_sources_current_snapshot"
            columns: ["current_snapshot_id"]
            isOneToOne: false
            referencedRelation: "source_snapshots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sources_created_by_user_id_fkey"
            columns: ["created_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sources_edition_id_fkey"
            columns: ["edition_id"]
            isOneToOne: false
            referencedRelation: "editions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sources_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sources_public_download_by_user_id_fkey"
            columns: ["public_download_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_invitations: {
        Row: {
          accepted_by_user_id: string | null
          activated_at: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by_user_id: string | null
          last_send_error: string | null
          revoked_at: string | null
          send_attempts: number
          sent_at: string | null
          staff_role: Database["public"]["Enums"]["staff_role"]
          status: Database["public"]["Enums"]["invitation_status"]
          token_hash: string | null
          updated_at: string
        }
        Insert: {
          accepted_by_user_id?: string | null
          activated_at?: string | null
          created_at?: string
          email: string
          expires_at: string
          id?: string
          invited_by_user_id?: string | null
          last_send_error?: string | null
          revoked_at?: string | null
          send_attempts?: number
          sent_at?: string | null
          staff_role: Database["public"]["Enums"]["staff_role"]
          status?: Database["public"]["Enums"]["invitation_status"]
          token_hash?: string | null
          updated_at?: string
        }
        Update: {
          accepted_by_user_id?: string | null
          activated_at?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by_user_id?: string | null
          last_send_error?: string | null
          revoked_at?: string | null
          send_attempts?: number
          sent_at?: string | null
          staff_role?: Database["public"]["Enums"]["staff_role"]
          status?: Database["public"]["Enums"]["invitation_status"]
          token_hash?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_invitations_accepted_by_user_id_fkey"
            columns: ["accepted_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_invitations_invited_by_user_id_fkey"
            columns: ["invited_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          completed_at: string | null
          created_at: string
          description: string | null
          dismissed_at: string | null
          due_at: string | null
          id: string
          origin: Database["public"]["Enums"]["task_origin"]
          participant_race_id: string
          source_change_event_id: string | null
          suggestion_key: string | null
          title: string
          updated_at: string
        }
        Insert: {
          completed_at?: string | null
          created_at?: string
          description?: string | null
          dismissed_at?: string | null
          due_at?: string | null
          id?: string
          origin?: Database["public"]["Enums"]["task_origin"]
          participant_race_id: string
          source_change_event_id?: string | null
          suggestion_key?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          description?: string | null
          dismissed_at?: string | null
          due_at?: string | null
          id?: string
          origin?: Database["public"]["Enums"]["task_origin"]
          participant_race_id?: string
          source_change_event_id?: string | null
          suggestion_key?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_participant_race_id_fkey"
            columns: ["participant_race_id"]
            isOneToOne: false
            referencedRelation: "participant_races"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_source_change_event_id_fkey"
            columns: ["source_change_event_id"]
            isOneToOne: false
            referencedRelation: "race_change_events"
            referencedColumns: ["id"]
          },
        ]
      }
      trail_profiles: {
        Row: {
          climb_comfort: Database["public"]["Enums"]["profile_comfort"] | null
          created_at: string
          descent_comfort: Database["public"]["Enums"]["profile_comfort"] | null
          fallback_trail_pace_seconds_per_km: number | null
          long_distance_experience:
            | Database["public"]["Enums"]["long_distance_experience"]
            | null
          profile_completed_at: string | null
          representative_distance_km: number | null
          representative_duration_seconds: number | null
          representative_effort_date: string | null
          representative_effort_label: string | null
          representative_elevation_gain_m: number | null
          updated_at: string
          user_id: string
          weekly_distance_km: number | null
          weekly_elevation_gain_m: number | null
        }
        Insert: {
          climb_comfort?: Database["public"]["Enums"]["profile_comfort"] | null
          created_at?: string
          descent_comfort?:
            | Database["public"]["Enums"]["profile_comfort"]
            | null
          fallback_trail_pace_seconds_per_km?: number | null
          long_distance_experience?:
            | Database["public"]["Enums"]["long_distance_experience"]
            | null
          profile_completed_at?: string | null
          representative_distance_km?: number | null
          representative_duration_seconds?: number | null
          representative_effort_date?: string | null
          representative_effort_label?: string | null
          representative_elevation_gain_m?: number | null
          updated_at?: string
          user_id: string
          weekly_distance_km?: number | null
          weekly_elevation_gain_m?: number | null
        }
        Update: {
          climb_comfort?: Database["public"]["Enums"]["profile_comfort"] | null
          created_at?: string
          descent_comfort?:
            | Database["public"]["Enums"]["profile_comfort"]
            | null
          fallback_trail_pace_seconds_per_km?: number | null
          long_distance_experience?:
            | Database["public"]["Enums"]["long_distance_experience"]
            | null
          profile_completed_at?: string | null
          representative_distance_km?: number | null
          representative_duration_seconds?: number | null
          representative_effort_date?: string | null
          representative_effort_label?: string | null
          representative_elevation_gain_m?: number | null
          updated_at?: string
          user_id?: string
          weekly_distance_km?: number | null
          weekly_elevation_gain_m?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "trail_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      user_equipment_items: {
        Row: {
          category: Database["public"]["Enums"]["gear_category"]
          created_at: string
          id: string
          label: string
          tags: string[]
          updated_at: string
          user_id: string
        }
        Insert: {
          category?: Database["public"]["Enums"]["gear_category"]
          created_at?: string
          id?: string
          label: string
          tags?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          category?: Database["public"]["Enums"]["gear_category"]
          created_at?: string
          id?: string
          label?: string
          tags?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_equipment_items_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      user_nutrition_products: {
        Row: {
          created_at: string
          custom_brand: string | null
          custom_caffeine_mg: number | null
          custom_carbs_g: number | null
          custom_category:
            | Database["public"]["Enums"]["nutrition_product_category"]
            | null
          custom_hydration_ml: number | null
          custom_name: string | null
          custom_serving_label: string | null
          custom_sodium_mg: number | null
          favorite: boolean
          id: string
          nutrition_product_id: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          custom_brand?: string | null
          custom_caffeine_mg?: number | null
          custom_carbs_g?: number | null
          custom_category?:
            | Database["public"]["Enums"]["nutrition_product_category"]
            | null
          custom_hydration_ml?: number | null
          custom_name?: string | null
          custom_serving_label?: string | null
          custom_sodium_mg?: number | null
          favorite?: boolean
          id?: string
          nutrition_product_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          custom_brand?: string | null
          custom_caffeine_mg?: number | null
          custom_carbs_g?: number | null
          custom_category?:
            | Database["public"]["Enums"]["nutrition_product_category"]
            | null
          custom_hydration_ml?: number | null
          custom_name?: string | null
          custom_serving_label?: string | null
          custom_sodium_mg?: number | null
          favorite?: boolean
          id?: string
          nutrition_product_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_nutrition_products_nutrition_product_id_fkey"
            columns: ["nutrition_product_id"]
            isOneToOne: false
            referencedRelation: "nutrition_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_nutrition_products_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      users: {
        Row: {
          avatar_illustration: string | null
          avatar_path: string | null
          avatar_url: string | null
          created_at: string
          email: string
          first_name: string | null
          id: string
          last_name: string | null
          locale: string
          platform_role: Database["public"]["Enums"]["platform_role"]
          sex: string | null
          staff_role: Database["public"]["Enums"]["staff_role"] | null
          timezone: string
          updated_at: string
        }
        Insert: {
          avatar_illustration?: string | null
          avatar_path?: string | null
          avatar_url?: string | null
          created_at?: string
          email: string
          first_name?: string | null
          id: string
          last_name?: string | null
          locale?: string
          platform_role?: Database["public"]["Enums"]["platform_role"]
          sex?: string | null
          staff_role?: Database["public"]["Enums"]["staff_role"] | null
          timezone?: string
          updated_at?: string
        }
        Update: {
          avatar_illustration?: string | null
          avatar_path?: string | null
          avatar_url?: string | null
          created_at?: string
          email?: string
          first_name?: string | null
          id?: string
          last_name?: string | null
          locale?: string
          platform_role?: Database["public"]["Enums"]["platform_role"]
          sex?: string | null
          staff_role?: Database["public"]["Enums"]["staff_role"] | null
          timezone?: string
          updated_at?: string
        }
        Relationships: []
      }
      weather_forecast_points: {
        Row: {
          apparent_temperature_c: number | null
          created_at: string
          distance_km: number | null
          elapsed_seconds: number | null
          fetched_at: string
          forecast_issued_at: string | null
          id: string
          latitude: number
          longitude: number
          outing_waypoint_id: string | null
          planned_datetime: string
          point_key: string
          precipitation_amount_mm: number | null
          precipitation_probability_pct: number | null
          provider_payload: Json | null
          race_waypoint_id: string | null
          route_altitude_m: number | null
          temperature_c: number | null
          virtual_segment_id: string | null
          weather_code: string | null
          weather_run_id: string
          wind_direction_deg: number | null
          wind_gust_kmh: number | null
          wind_speed_kmh: number | null
        }
        Insert: {
          apparent_temperature_c?: number | null
          created_at?: string
          distance_km?: number | null
          elapsed_seconds?: number | null
          fetched_at: string
          forecast_issued_at?: string | null
          id?: string
          latitude: number
          longitude: number
          outing_waypoint_id?: string | null
          planned_datetime: string
          point_key: string
          precipitation_amount_mm?: number | null
          precipitation_probability_pct?: number | null
          provider_payload?: Json | null
          race_waypoint_id?: string | null
          route_altitude_m?: number | null
          temperature_c?: number | null
          virtual_segment_id?: string | null
          weather_code?: string | null
          weather_run_id: string
          wind_direction_deg?: number | null
          wind_gust_kmh?: number | null
          wind_speed_kmh?: number | null
        }
        Update: {
          apparent_temperature_c?: number | null
          created_at?: string
          distance_km?: number | null
          elapsed_seconds?: number | null
          fetched_at?: string
          forecast_issued_at?: string | null
          id?: string
          latitude?: number
          longitude?: number
          outing_waypoint_id?: string | null
          planned_datetime?: string
          point_key?: string
          precipitation_amount_mm?: number | null
          precipitation_probability_pct?: number | null
          provider_payload?: Json | null
          race_waypoint_id?: string | null
          route_altitude_m?: number | null
          temperature_c?: number | null
          virtual_segment_id?: string | null
          weather_code?: string | null
          weather_run_id?: string
          wind_direction_deg?: number | null
          wind_gust_kmh?: number | null
          wind_speed_kmh?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "weather_forecast_points_outing_waypoint_id_fkey"
            columns: ["outing_waypoint_id"]
            isOneToOne: false
            referencedRelation: "outing_waypoints"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "weather_forecast_points_race_waypoint_id_fkey"
            columns: ["race_waypoint_id"]
            isOneToOne: false
            referencedRelation: "race_waypoints"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "weather_forecast_points_virtual_segment_id_fkey"
            columns: ["virtual_segment_id"]
            isOneToOne: false
            referencedRelation: "race_segments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "weather_forecast_points_weather_run_id_fkey"
            columns: ["weather_run_id"]
            isOneToOne: false
            referencedRelation: "weather_forecast_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      weather_forecast_runs: {
        Row: {
          astronomy_version: string | null
          completeness_status: Database["public"]["Enums"]["weather_run_completeness"]
          conditions_config_version: string | null
          conditions_engine_version: string | null
          created_at: string
          failure_code: string | null
          fetched_at: string
          forecast_issued_at: string | null
          id: string
          input_hash: string | null
          input_snapshot: Json
          normalizer_version: string | null
          outing_id: string | null
          provider: string
          provider_config_version: string | null
          provider_model: string | null
          race_plan_id: string | null
          sampling_config_version: string | null
          scope: Database["public"]["Enums"]["weather_scope"]
          status: Database["public"]["Enums"]["weather_run_status"]
          timezone: string
        }
        Insert: {
          astronomy_version?: string | null
          completeness_status?: Database["public"]["Enums"]["weather_run_completeness"]
          conditions_config_version?: string | null
          conditions_engine_version?: string | null
          created_at?: string
          failure_code?: string | null
          fetched_at?: string
          forecast_issued_at?: string | null
          id?: string
          input_hash?: string | null
          input_snapshot?: Json
          normalizer_version?: string | null
          outing_id?: string | null
          provider: string
          provider_config_version?: string | null
          provider_model?: string | null
          race_plan_id?: string | null
          sampling_config_version?: string | null
          scope: Database["public"]["Enums"]["weather_scope"]
          status?: Database["public"]["Enums"]["weather_run_status"]
          timezone: string
        }
        Update: {
          astronomy_version?: string | null
          completeness_status?: Database["public"]["Enums"]["weather_run_completeness"]
          conditions_config_version?: string | null
          conditions_engine_version?: string | null
          created_at?: string
          failure_code?: string | null
          fetched_at?: string
          forecast_issued_at?: string | null
          id?: string
          input_hash?: string | null
          input_snapshot?: Json
          normalizer_version?: string | null
          outing_id?: string | null
          provider?: string
          provider_config_version?: string | null
          provider_model?: string | null
          race_plan_id?: string | null
          sampling_config_version?: string | null
          scope?: Database["public"]["Enums"]["weather_scope"]
          status?: Database["public"]["Enums"]["weather_run_status"]
          timezone?: string
        }
        Relationships: [
          {
            foreignKeyName: "weather_forecast_runs_outing_id_fkey"
            columns: ["outing_id"]
            isOneToOne: false
            referencedRelation: "outings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "weather_forecast_runs_race_plan_id_fkey"
            columns: ["race_plan_id"]
            isOneToOne: false
            referencedRelation: "race_plans"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_organization_invitation: {
        Args: { p_token_hash: string }
        Returns: string
      }
      accept_participant_invitation: {
        Args: { p_token_hash: string }
        Returns: string
      }
      accept_staff_invitation: {
        Args: { p_token_hash: string }
        Returns: Database["public"]["Enums"]["staff_role"]
      }
      acknowledge_official_changes: {
        Args: { p_participant_race_id: string }
        Returns: number
      }
      acknowledge_start_changes: {
        Args: { p_participant_race_id: string }
        Returns: number
      }
      add_edition_documents: {
        Args: { p_documents: Json; p_edition_id: string }
        Returns: number
      }
      add_edition_file: {
        Args: {
          p_content_hash: string
          p_edition_id: string
          p_race_id?: string
          p_size_bytes: number
          p_storage_path: string
          p_title: string
        }
        Returns: Json
      }
      add_event_site_gallery_photo: {
        Args: { p_alt: string; p_event_id: string; p_path: string }
        Returns: undefined
      }
      add_outing_equipment: {
        Args: { p_labels: string[]; p_outing_id: string }
        Returns: number
      }
      add_race_equipment: {
        Args: {
          p_condition: string
          p_detail: string
          p_fact_key: string
          p_label: string
          p_note?: string
          p_race_ids: string[]
          p_requirement: string
          p_trust_level: Database["public"]["Enums"]["trust_level"]
        }
        Returns: number
      }
      admin_archive_nutrition_product: {
        Args: { p_product_id: string }
        Returns: undefined
      }
      admin_beta_testers: {
        Args: never
        Returns: {
          email: string
          first_name: string
          last_activity_at: string
          last_name: string
          last_step: string
          steps_reached: number
          user_id: string
        }[]
      }
      admin_beta_usage_steps: {
        Args: never
        Returns: {
          step: string
          testers: number
          total_testers: number
        }[]
      }
      admin_beta_usage_weeks: {
        Args: { p_now?: string; p_weeks?: number }
        Returns: {
          active_testers: number
          week_start: string
        }[]
      }
      admin_cancel_beta_reservation: {
        Args: { p_email: string }
        Returns: undefined
      }
      admin_change_event_organization: {
        Args: { p_event_id: string; p_organization_id: string }
        Returns: boolean
      }
      admin_count_nutrition_products: {
        Args: never
        Returns: {
          status: Database["public"]["Enums"]["nutrition_product_status"]
          total: number
        }[]
      }
      admin_create_event: { Args: { p_payload: Json }; Returns: string }
      admin_create_event_for_race_request: {
        Args: { p_group_key: string; p_payload: Json }
        Returns: string
      }
      admin_create_organization: {
        Args: {
          p_contact_email?: string
          p_name: string
          p_slug: string
          p_website_url?: string
        }
        Returns: string
      }
      admin_decline_race_requests: {
        Args: { p_group_key: string }
        Returns: number
      }
      admin_delete_draft_event: { Args: { p_event_id: string }; Returns: Json }
      admin_delete_guide: { Args: { p_guide_id: string }; Returns: string }
      admin_delete_nutrition_product: {
        Args: { p_product_id: string }
        Returns: undefined
      }
      admin_delete_organization: {
        Args: { p_organization_id: string }
        Returns: undefined
      }
      admin_delete_race_intelligence_backtest: {
        Args: { p_backtest_id: string }
        Returns: undefined
      }
      admin_dismiss_report: {
        Args: { p_report_id: string }
        Returns: undefined
      }
      admin_get_event_discovery: { Args: { p_event_id: string }; Returns: Json }
      admin_get_event_race_discovery: {
        Args: { p_event_id: string }
        Returns: Json
      }
      admin_get_guide: { Args: { p_guide_id: string }; Returns: Json }
      admin_get_nutrition_product: {
        Args: { p_product_id: string }
        Returns: {
          brand: string | null
          caffeine_mg: number
          calories_kcal: number | null
          carbs_g: number
          category: Database["public"]["Enums"]["nutrition_product_category"]
          created_at: string
          fat_g: number | null
          fiber_g: number | null
          glucose_fructose_ratio: string | null
          hydration_ml: number
          id: string
          image_url: string | null
          is_gluten_free: boolean | null
          is_organic: boolean | null
          is_vegan: boolean | null
          magnesium_mg: number | null
          name: string
          potassium_mg: number | null
          protein_g: number | null
          purchase_is_affiliate: boolean
          purchase_url: string | null
          search_key: string | null
          serving_label: string | null
          serving_quantity: number | null
          serving_unit: string | null
          sodium_mg: number
          source_url: string | null
          status: Database["public"]["Enums"]["nutrition_product_status"]
          tags: string[]
          texture: Database["public"]["Enums"]["nutrition_texture"] | null
          updated_at: string
          variant: string | null
          verified_at: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "nutrition_products"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      admin_get_organization: {
        Args: { p_organization_id: string }
        Returns: {
          contact_email: string
          created_at: string
          name: string
          organization_id: string
          slug: string
          status: Database["public"]["Enums"]["organization_status"]
          updated_at: string
          website_url: string
        }[]
      }
      admin_get_organization_dependencies: {
        Args: { p_organization_id: string }
        Returns: {
          kind: string
          total: number
        }[]
      }
      admin_get_race_discovery: { Args: { p_group_key: string }; Returns: Json }
      admin_get_report: {
        Args: { p_report_id: string }
        Returns: {
          created_at: string
          details: string
          reason: Database["public"]["Enums"]["report_reason"]
          report_id: string
          reporter_email: string
          resolved_at: string
          status: Database["public"]["Enums"]["report_status"]
          target_author_email: string
          target_content: string
          target_kind: string
        }[]
      }
      admin_get_user: {
        Args: { p_user_id: string }
        Returns: {
          created_at: string
          email: string
          entitlement_level: string
          entitlements_detail: Json
          first_name: string
          last_name: string
          locale: string
          platform_role: Database["public"]["Enums"]["platform_role"]
          races_count: number
          timezone: string
          user_id: string
        }[]
      }
      admin_grant_beta_access: {
        Args: { p_emails: string[]; p_ends_at: string; p_reason?: string }
        Returns: Json
      }
      admin_grant_support_entitlement: {
        Args: {
          p_ends_at: string
          p_kind: string
          p_participant_race_id: string
          p_reason: string
          p_user_id: string
        }
        Returns: string
      }
      admin_hide_reported_content: {
        Args: { p_report_id: string }
        Returns: number
      }
      admin_import_nutrition_products: {
        Args: { p_products: Json }
        Returns: {
          created_count: number
          updated_count: number
        }[]
      }
      admin_import_race_catalogue: {
        Args: { p_entries: Json; p_label?: string }
        Returns: {
          inserted: number
          skipped: number
        }[]
      }
      admin_launch_race_discovery: {
        Args: { p_group_key: string; p_site_url?: string }
        Returns: string
      }
      admin_list_audit: {
        Args: { p_families?: string[]; p_limit?: number; p_offset?: number }
        Returns: {
          action: string
          actor_email: string
          actor_name: string
          after_data: Json
          created_at: string
          entity_id: string
          entity_table: string
          entry_id: number
          organization_name: string
          request_id: string
        }[]
      }
      admin_list_beta_access: {
        Args: never
        Returns: {
          email: string
          ends_at: string
          first_name: string
          grant_id: string
          last_name: string
          reason: string
          reserved: boolean
          starts_at: string
          status: string
        }[]
      }
      admin_list_fact_candidates: {
        Args: { p_limit?: number }
        Returns: {
          candidate_id: string
          category: Database["public"]["Enums"]["fact_category"]
          confidence_label: string
          conflict_status: string
          event_name: string
          extracted_at: string
          fact_key: string
          race_id: string
          race_name: string
          status: string
          value_text: string
        }[]
      }
      admin_list_guides: {
        Args: never
        Returns: {
          first_published_at: string
          id: string
          reviewed_on: string
          slug: string
          source: string
          status: string
          title: string
          updated_at: string
        }[]
      }
      admin_list_jobs: {
        Args: { p_limit?: number }
        Returns: {
          attempts: number
          available_at: string
          completed_at: string
          created_at: string
          event_name: string
          idempotency_key: string
          job_id: string
          job_type: string
          last_error: string
          max_attempts: number
          source_title: string
          started_at: string
          status: string
        }[]
      }
      admin_list_nutrition_products: {
        Args: {
          p_category?: Database["public"]["Enums"]["nutrition_product_category"]
          p_limit?: number
          p_offset?: number
          p_query?: string
          p_status?: Database["public"]["Enums"]["nutrition_product_status"]
        }
        Returns: {
          brand: string
          caffeine_mg: number
          calories_kcal: number
          carbs_g: number
          category: Database["public"]["Enums"]["nutrition_product_category"]
          hydration_ml: number
          image_url: string
          in_use: boolean
          name: string
          product_id: string
          purchase_is_affiliate: boolean
          purchase_url: string
          serving_quantity: number
          serving_unit: string
          sodium_mg: number
          source_url: string
          status: Database["public"]["Enums"]["nutrition_product_status"]
          tags: string[]
          updated_at: string
          variant: string
          verified_at: string
        }[]
      }
      admin_list_organizations: {
        Args: { p_limit?: number }
        Returns: {
          contact_email: string
          created_at: string
          events_count: number
          members_count: number
          name: string
          organization_id: string
          races_count: number
          slug: string
          status: Database["public"]["Enums"]["organization_status"]
        }[]
      }
      admin_list_race_catalogue: {
        Args: { p_entry_id?: string; p_limit?: number; p_query?: string }
        Returns: {
          city: string
          country_code: string
          created_at: string
          discovery_status: string
          draft_event_id: string
          event_id: string
          event_name: string
          id: string
          import_label: string
          name: string
          requests: number
          usual_month: number
          website_url: string
        }[]
      }
      admin_list_race_requests: {
        Args: { p_status?: string }
        Returns: {
          catalogue_entry_id: string
          city: string
          country_code: string
          discovery_status: string
          draft_event_id: string
          draft_event_name: string
          draft_event_status: string
          event_id: string
          event_name: string
          first_requested_at: string
          group_key: string
          last_requested_at: string
          month: number
          name: string
          requests: number
          website_url: string
        }[]
      }
      admin_list_reports: {
        Args: { p_limit?: number }
        Returns: {
          created_at: string
          reason: Database["public"]["Enums"]["report_reason"]
          report_id: string
          resolved_at: string
          status: Database["public"]["Enums"]["report_status"]
          target_kind: string
        }[]
      }
      admin_list_sources: {
        Args: { p_limit?: number }
        Returns: {
          chunks_count: number
          edition_year: number
          event_name: string
          imported_at: string
          snapshot_retrieved_at: string
          source_id: string
          source_type: Database["public"]["Enums"]["source_type"]
          status: Database["public"]["Enums"]["source_status"]
          title: string
          url: string
        }[]
      }
      admin_list_user_participations: {
        Args: { p_user_id: string }
        Returns: {
          edition_year: number
          event_name: string
          participant_race_id: string
          race_name: string
          race_start: string
          race_timezone: string
          registration: Json
          registration_source: string
          status: string
        }[]
      }
      admin_platform_audience: {
        Args: { p_now?: string }
        Returns: {
          accounts_last_7_days: number
          accounts_total: number
          beta_reservations: number
          beta_testers: number
          organizer_included_active: number
          plus_active: number
          race_pass_active: number
        }[]
      }
      admin_platform_counters: {
        Args: never
        Returns: {
          candidates_pending: number
          editions_total: number
          events_published: number
          events_total: number
          jobs_failed: number
          organizations_active: number
          organizations_total: number
          participations_active: number
          products_draft: number
          races_published: number
          races_total: number
          reports_open: number
          sources_failed: number
        }[]
      }
      admin_platform_weeks: {
        Args: { p_now?: string; p_weeks?: number }
        Returns: {
          active_users: number
          new_accounts: number
          plans_generated: number
          plus_started: number
          questions_asked: number
          race_passes: number
          races_added: number
          week_start: string
        }[]
      }
      admin_race_intelligence_backtest_input: {
        Args: { p_race_id: string }
        Returns: Json
      }
      admin_race_intelligence_backtests: {
        Args: { p_race_id: string }
        Returns: Json
      }
      admin_record_race_intelligence_backtest: {
        Args: {
          p_race_id: string
          p_report: Json
          p_rights_confirmed: boolean
          p_row_count: number
          p_run_id: string
          p_source_label: string
        }
        Returns: string
      }
      admin_refresh_event_discovery: {
        Args: { p_event_id: string }
        Returns: string
      }
      admin_repere_calibration_samples: {
        Args: never
        Returns: {
          actual_duration_seconds: number
          course_distance_km: number
          course_elevation_gain_m: number
          months_before: number
          reference_distance_km: number
          reference_duration_seconds: number
          reference_elevation_gain_m: number
          source: string
        }[]
      }
      admin_resolve_race_requests: {
        Args: { p_event_id: string; p_group_key: string }
        Returns: number
      }
      admin_retry_job: { Args: { p_job_id: string }; Returns: number }
      admin_revoke_beta_access: {
        Args: { p_grant_id: string; p_reason?: string }
        Returns: undefined
      }
      admin_revoke_support_entitlement: {
        Args: { p_entitlement_id: string; p_reason: string }
        Returns: undefined
      }
      admin_runner_feedback: {
        Args: never
        Returns: {
          edition_year: number
          event_name: string
          feedback_text: string
          helped_most: string[]
          improve_areas: string[]
          pluka_help: Database["public"]["Enums"]["pluka_help_level"]
          race_day: string
          race_name: string
          sent_on: string
        }[]
      }
      admin_save_guide: {
        Args: {
          p_body: Json
          p_description: string
          p_guide_id: string
          p_h1: string
          p_related_href: string
          p_related_label: string
          p_slug: string
          p_title: string
        }
        Returns: string
      }
      admin_save_nutrition_product: {
        Args: { p_product: Json; p_product_id: string }
        Returns: string
      }
      admin_search_users: {
        Args: { p_limit?: number; p_query?: string }
        Returns: {
          created_at: string
          email: string
          entitlement_level: string
          first_name: string
          last_name: string
          platform_role: Database["public"]["Enums"]["platform_role"]
          races_count: number
          user_id: string
        }[]
      }
      admin_set_edition_participants_included: {
        Args: { p_edition_id: string; p_included: boolean }
        Returns: undefined
      }
      admin_set_guide_status: {
        Args: { p_guide_id: string; p_status: string }
        Returns: string
      }
      admin_set_race_intelligence_pilot: {
        Args: { p_enabled: boolean; p_organization_id: string }
        Returns: undefined
      }
      admin_set_referral_code_active: {
        Args: { p_active: boolean; p_edition_id: string }
        Returns: undefined
      }
      admin_set_support_entitlement_end: {
        Args: { p_ends_at: string; p_entitlement_id: string }
        Returns: undefined
      }
      admin_upcoming_editions: {
        Args: { p_days?: number; p_today?: string }
        Returns: {
          activated: number
          edition_id: string
          edition_status: Database["public"]["Enums"]["edition_status"]
          end_date: string
          event_id: string
          event_name: string
          participations: number
          races_count: number
          start_date: string
          with_plan: number
          year: number
        }[]
      }
      admin_update_organization: {
        Args: {
          p_contact_email: string
          p_name: string
          p_organization_id: string
          p_status: Database["public"]["Enums"]["organization_status"]
          p_website_url: string
        }
        Returns: number
      }
      admin_user_beta_usage: {
        Args: { p_user_id: string }
        Returns: {
          first_at: string
          last_at: string
          step: string
          times: number
        }[]
      }
      admin_validate_nutrition_product: {
        Args: { p_product_id: string }
        Returns: undefined
      }
      apply_nutrition_to_active_plan: {
        Args: {
          p_diff: Json
          p_engine_config_version: string
          p_engine_version: string
          p_from_nutrition_plan_id: string
          p_input_hash: string
          p_input_snapshot: Json
          p_kept: Json
          p_participant_race_id: string
        }
        Returns: string
      }
      ask_pluka: {
        Args: {
          p_conversation_id: string
          p_participant_race_id: string
          p_question: string
        }
        Returns: Json
      }
      ask_pluka_conversation: {
        Args: { p_conversation_id: string; p_participant_race_id: string }
        Returns: Json
      }
      assistant_link_view: { Args: { p_token_hash: string }; Returns: Json }
      attach_participant_race: {
        Args: { p_race_id: string; p_referral_code?: string }
        Returns: string
      }
      billing_receive_webhook: {
        Args: { p_provider: string; p_raw_body: string; p_signature: string }
        Returns: string
      }
      billing_record_checkout_event: {
        Args: {
          p_checkout_reference: string
          p_event_id: string
          p_event_type: string
          p_occurred_at: string
          p_outcome: string
          p_payload_hash: string
          p_payment_reference: string
          p_provider: string
        }
        Returns: string
      }
      cancel_account_deletion: { Args: never; Returns: boolean }
      commit_participant_import: {
        Args: { p_import_id: string }
        Returns: Json
      }
      community_moderation_queue: {
        Args: { p_edition_id: string }
        Returns: Json
      }
      community_thread_read: { Args: { p_thread_id: string }; Returns: Json }
      community_threads_list: {
        Args: { p_edition_id: string }
        Returns: {
          author_avatar: Json
          author_label: string
          category: Database["public"]["Enums"]["community_category"]
          created_at: string
          edition_year: number
          id: string
          is_mine: boolean
          last_activity_at: string
          race_id: string
          race_name: string
          reply_count: number
          review: Json
          status: Database["public"]["Enums"]["community_content_status"]
          title: string
          useful_by_me: boolean
          useful_count: number
          waypoint_id: string
          waypoint_name: string
        }[]
      }
      copy_previous_race_course: {
        Args: { p_race_id: string }
        Returns: number
      }
      correct_participant_registration: {
        Args: { p_bib: string; p_participant_race_id: string; p_wave: string }
        Returns: undefined
      }
      create_assistant_link: {
        Args: { p_assistant_id: string; p_token_hash: string }
        Returns: undefined
      }
      create_community_thread: {
        Args: {
          p_body: string
          p_category: Database["public"]["Enums"]["community_category"]
          p_edition_id: string
          p_race_id?: string
          p_title: string
          p_waypoint_id?: string
        }
        Returns: string
      }
      create_organizer_brief_share: {
        Args: { p_edition_id: string; p_token_hash: string }
        Returns: string
      }
      create_outing: {
        Args: {
          p_geometry_ewkt: string
          p_outing: Json
          p_points: Json
          p_quota?: Json
        }
        Returns: string
      }
      create_participant_import: {
        Args: {
          p_edition_id: string
          p_file_name: string
          p_headers: Json
          p_rows: Json
        }
        Returns: string
      }
      decide_fact_candidate: {
        Args: {
          p_action: string
          p_actor_user_id: string
          p_candidate_id: string
          p_note?: string
        }
        Returns: string
      }
      decline_participant_invitation: {
        Args: { p_token_hash: string }
        Returns: string
      }
      delete_community_content: {
        Args: { p_post_id: string; p_thread_id: string }
        Returns: undefined
      }
      disable_nutrition: {
        Args: { p_participant_race_id: string }
        Returns: undefined
      }
      disable_outing_nutrition: {
        Args: { p_outing_id: string }
        Returns: undefined
      }
      discard_participant_import: {
        Args: { p_import_id: string }
        Returns: undefined
      }
      duplicate_edition: {
        Args: {
          p_end_date?: string
          p_source_edition_id: string
          p_start_date: string
          p_year: number
        }
        Returns: string
      }
      enqueue_race_gpx: {
        Args: {
          p_content_hash: string
          p_race_id: string
          p_storage_path: string
          p_title?: string
        }
        Returns: string
      }
      enqueue_source_ingest: {
        Args: {
          p_edition_id: string
          p_race_id?: string
          p_source_type: Database["public"]["Enums"]["source_type"]
          p_title: string
          p_url?: string
        }
        Returns: string
      }
      event_site_document_path: {
        Args: { p_source_id: string }
        Returns: string
      }
      event_site_documents: {
        Args: { p_edition_id: string }
        Returns: {
          has_file: boolean
          id: string
          public_download_at: string
          source_type: Database["public"]["Enums"]["source_type"]
          title: string
          url: string
        }[]
      }
      event_site_public: { Args: { p_slug: string }; Returns: Json }
      export_my_data: { Args: never; Returns: Json }
      get_course_preprocessing_input: {
        Args: { p_race_id: string }
        Returns: Json
      }
      get_fact_candidate_scope: {
        Args: { p_candidate_id: string }
        Returns: {
          candidate_id: string
          category: Database["public"]["Enums"]["fact_category"]
          conflict_status: string
          evidence_count: number
          fact_key: string
          matched_fact_id: string
          organization_id: string
          origin: string
          race_id: string
          status: string
          unit: string
          value_number: number
          value_text: string
        }[]
      }
      get_my_purchase: {
        Args: { p_purchase_id: string }
        Returns: {
          amount_minor: number
          conflict: boolean
          currency: string
          participant_race_id: string
          product_key: string
          provider: string
          provider_checkout_reference: string
          status: string
        }[]
      }
      get_participant_import: { Args: { p_import_id: string }; Returns: Json }
      get_plus_offer: {
        Args: never
        Returns: {
          active: boolean
          amount_minor: number
          currency: string
          monthly_amount_minor: number
        }[]
      }
      get_published_guide: {
        Args: { p_slug: string }
        Returns: {
          body: Json
          description: string
          first_published_at: string
          h1: string
          related_href: string
          related_label: string
          reviewed_on: string
          slug: string
          title: string
          updated_at: string
        }[]
      }
      get_race_gpx_import: { Args: { p_race_id: string }; Returns: Json }
      get_race_pass_offer: {
        Args: { p_participant_race_id: string }
        Returns: {
          coverage: string
          currency: string
          early_amount_minor: number
          pending_purchase_id: string
          race_start: string
          race_timezone: string
          registration_day: string
          registration_origin: string
          standard_amount_minor: number
        }[]
      }
      hide_community_content: {
        Args: {
          p_note?: string
          p_post_id?: string
          p_reason?: Database["public"]["Enums"]["report_reason"]
          p_thread_id?: string
        }
        Returns: number
      }
      hook_before_user_created: { Args: { event: Json }; Returns: Json }
      keep_community_content: {
        Args: { p_post_id?: string; p_thread_id?: string }
        Returns: number
      }
      list_assistant_links: {
        Args: { p_participant_race_id: string }
        Returns: {
          assistant_id: string
          created_at: string
          last_used_at: string
        }[]
      }
      list_discarded_fact_candidates: {
        Args: { p_limit?: number; p_race_id: string }
        Returns: {
          candidate_id: string
          category: Database["public"]["Enums"]["fact_category"]
          discard_note: string
          discarded_at: string
          excerpt: string
          fact_key: string
          origin: string
          page_number: number
          source_title: string
          source_url: string
          status: string
          unit: string
          value_json: Json
          value_number: number
          value_text: string
        }[]
      }
      list_edition_documents: { Args: { p_edition_id: string }; Returns: Json }
      list_edition_participants: {
        Args: { p_edition_id: string; p_limit?: number }
        Returns: Json
      }
      list_fact_candidates_for_review: {
        Args: { p_limit?: number; p_race_id: string }
        Returns: {
          block_content: string
          block_index: number
          candidate_id: string
          category: Database["public"]["Enums"]["fact_category"]
          chunk_index: number
          confidence_label: string
          conflict_status: string
          conflict_type: string
          excerpt: string
          extracted_at: string
          fact_key: string
          locator: Json
          matched_fact_id: string
          model: string
          notes: string
          organization_name: string
          origin: string
          page_number: number
          provider: string
          published_trust_level: Database["public"]["Enums"]["trust_level"]
          published_unit: string
          published_value_json: Json
          published_value_number: number
          published_value_text: string
          published_version_id: string
          race_id: string
          section_path: Json
          snapshot_content_hash: string
          snapshot_id: string
          snapshot_retrieved_at: string
          source_title: string
          source_type: Database["public"]["Enums"]["source_type"]
          source_url: string
          status: string
          unit: string
          value_json: Json
          value_number: number
          value_text: string
        }[]
      }
      list_fact_publication_acts: {
        Args: { p_limit?: number; p_race_id: string }
        Returns: {
          act_id: string
          action: string
          actor_role: Database["public"]["Enums"]["organization_member_role"]
          actor_user_id: string
          authority: string
          candidate_id: string
          created_at: string
          fact_id: string
          fact_version_id: string
          note: string
          original_value: Json
          published_value: Json
          trust_level: Database["public"]["Enums"]["trust_level"]
        }[]
      }
      list_official_changes: {
        Args: { p_limit?: number; p_participant_race_id: string }
        Returns: {
          category: Database["public"]["Enums"]["fact_category"]
          change_event_id: string
          change_kind: string
          modules: string[]
          new_json: Json
          new_number: number
          new_text: string
          new_unit: string
          previous_json: Json
          previous_number: number
          previous_text: string
          previous_unit: string
          published_at: string
          seen: boolean
          severity: Database["public"]["Enums"]["change_severity"]
        }[]
      }
      list_plan_fact_dependencies: {
        Args: { p_race_id: string }
        Returns: {
          dependency_key: string
          dependency_type: Database["public"]["Enums"]["plan_dependency_type"]
          race_fact_version_id: string
        }[]
      }
      list_published_guides: {
        Args: never
        Returns: {
          description: string
          h1: string
          related_href: string
          related_label: string
          reviewed_on: string
          slug: string
          source: string
          status: string
          title: string
          updated_at: string
        }[]
      }
      list_race_fact_history: { Args: { p_fact_id: string }; Returns: Json }
      list_race_facts_for_editing: {
        Args: { p_race_id: string }
        Returns: Json
      }
      my_nutrition_product_usage: {
        Args: never
        Returns: {
          kind: string
          label: string
          target_id: string
          user_product_id: string
        }[]
      }
      my_post_race_publication: {
        Args: { p_participant_race_id: string }
        Returns: Json
      }
      my_staff_role: {
        Args: never
        Returns: Database["public"]["Enums"]["staff_role"]
      }
      nutrition_search_fold: { Args: { p_text: string }; Returns: string }
      org_change_member_role: {
        Args: {
          p_organization_id: string
          p_role: Database["public"]["Enums"]["organization_member_role"]
          p_user_id: string
        }
        Returns: boolean
      }
      org_count_participant_reminders: {
        Args: { p_edition_id: string }
        Returns: number
      }
      org_declare_start_wave: {
        Args: { p_name: string; p_race_id: string; p_start_datetime: string }
        Returns: string
      }
      org_delete_start_wave: { Args: { p_wave_id: string }; Returns: undefined }
      org_export_edition_participants: {
        Args: { p_edition_id: string }
        Returns: {
          bib: string
          email: string
          first_name: string
          last_name: string
          pluka_status: string
          race_name: string
          registered_on: string
          registration_origin: string
          wave: string
        }[]
      }
      org_get_referral_code: {
        Args: { p_edition_id: string }
        Returns: {
          active: boolean
          code: string
        }[]
      }
      org_invite_member: {
        Args: {
          p_email: string
          p_organization_id: string
          p_role: Database["public"]["Enums"]["organization_member_role"]
        }
        Returns: string
      }
      org_list_contact_optouts: {
        Args: { p_edition_id: string }
        Returns: {
          participant_race_id: string
        }[]
      }
      org_list_invitations: {
        Args: { p_organization_id: string }
        Returns: {
          created_at: string
          email: string
          expires_at: string
          invitation_id: string
          role: Database["public"]["Enums"]["organization_member_role"]
          send_failed: boolean
          sent_at: string
          status: Database["public"]["Enums"]["invitation_status"]
        }[]
      }
      org_list_members: {
        Args: { p_organization_id: string }
        Returns: {
          email: string
          first_name: string
          joined_at: string
          last_name: string
          role: Database["public"]["Enums"]["organization_member_role"]
          user_id: string
        }[]
      }
      org_list_participant_invitations: {
        Args: { p_edition_id: string }
        Returns: {
          created_at: string
          participant_race_id: string
          send_failed: boolean
          sent_at: string
          status: Database["public"]["Enums"]["invitation_status"]
        }[]
      }
      org_list_shared_emergency_contacts: {
        Args: { p_edition_id: string }
        Returns: {
          participant_race_id: string
        }[]
      }
      org_list_start_waves: {
        Args: { p_edition_id: string }
        Returns: {
          name: string
          participants: number
          race_id: string
          start_datetime: string
          wave_id: string
        }[]
      }
      org_race_adoption: {
        Args: { p_edition_id: string }
        Returns: {
          activated: number
          invited: number
          race_id: string
          registered: number
          with_assistance: number
          with_nutrition: number
          with_plan: number
        }[]
      }
      org_remind_participant_invitations: {
        Args: { p_edition_id: string }
        Returns: number
      }
      org_remove_member: {
        Args: { p_organization_id: string; p_user_id: string }
        Returns: undefined
      }
      org_revoke_invitation: {
        Args: { p_invitation_id: string }
        Returns: undefined
      }
      org_send_participant_invitations: {
        Args: { p_edition_id: string; p_participant_race_ids?: string[] }
        Returns: number
      }
      org_update_start_wave: {
        Args: { p_name: string; p_start_datetime: string; p_wave_id: string }
        Returns: string
      }
      org_view_emergency_contact: {
        Args: { p_participant_race_id: string }
        Returns: {
          first_name: string
          last_name: string
          phone: string
          relationship_label: string
          shared_at: string
        }[]
      }
      organizer_brief: { Args: { p_edition_id: string }; Returns: Json }
      organizer_brief_by_token: {
        Args: { p_token_hash: string }
        Returns: Json
      }
      organizer_question_insights: {
        Args: { p_race_id: string }
        Returns: Json
      }
      organizer_race_intelligence: {
        Args: { p_race_id: string }
        Returns: Json
      }
      outing_track: { Args: { p_outing_id: string }; Returns: Json }
      persist_race_plan: {
        Args: {
          p_actor_user_id: string
          p_cutoff_statuses: Json
          p_dependencies: Json
          p_participant_race_id: string
          p_segments: Json
          p_summary: Json
          p_waypoints: Json
        }
        Returns: {
          race_plan_id: string
          version: number
        }[]
      }
      place_nutrition_orphan: {
        Args: {
          p_distance_km: number
          p_elapsed_seconds: number
          p_label: string
          p_orphan_key: string
          p_participant_race_id: string
          p_quantities: number[]
          p_target_key: string
          p_user_product_ids: string[]
        }
        Returns: undefined
      }
      preview_organization_invitation: {
        Args: { p_token_hash: string }
        Returns: {
          organization_name: string
          role: Database["public"]["Enums"]["organization_member_role"]
          state: string
        }[]
      }
      preview_participant_invitation: {
        Args: { p_token_hash: string }
        Returns: {
          event_name: string
          included: boolean
          masked_email: string
          organization_name: string
          prepaid: boolean
          race_name: string
          race_start: string
          race_timezone: string
          state: string
        }[]
      }
      preview_staff_invitation: {
        Args: { p_token_hash: string }
        Returns: {
          staff_role: Database["public"]["Enums"]["staff_role"]
          state: string
        }[]
      }
      previous_race_course: {
        Args: { p_race_id: string }
        Returns: {
          source_year: number
          waypoint_count: number
        }[]
      }
      publish_fact_candidate: {
        Args: {
          p_actor_user_id: string
          p_candidate_id: string
          p_note?: string
          p_resolve_conflict?: boolean
          p_trust_level: Database["public"]["Enums"]["trust_level"]
          p_unit?: string
          p_value_json?: Json
          p_value_number?: number
          p_value_text?: string
        }
        Returns: {
          action: string
          fact_id: string
          fact_version_id: string
          superseded_version_id: string
          version_number: number
        }[]
      }
      publish_post_race_review: {
        Args: {
          p_advice: string
          p_participant_race_id: string
          p_show_change: boolean
          p_show_finish_time: boolean
          p_show_first_name: boolean
          p_title: string
          p_waypoint_id?: string
        }
        Returns: string
      }
      publish_race_answer: {
        Args: {
          p_category: Database["public"]["Enums"]["fact_category"]
          p_note?: string
          p_race_id: string
          p_text: string
        }
        Returns: string
      }
      race_intelligence_pilot: {
        Args: { p_organization_id: string }
        Returns: Json
      }
      race_search_key: { Args: { p_text: string }; Returns: string }
      remove_event_site_gallery_photo: {
        Args: { p_photo_id: string }
        Returns: undefined
      }
      remove_my_nutrition_product: {
        Args: { p_user_product_id: string }
        Returns: undefined
      }
      reopen_fact_candidate: {
        Args: { p_candidate_id: string; p_note?: string }
        Returns: string
      }
      reply_community_thread: {
        Args: { p_body: string; p_thread_id: string }
        Returns: string
      }
      report_community_content: {
        Args: {
          p_details?: string
          p_post_id: string
          p_reason: Database["public"]["Enums"]["report_reason"]
          p_thread_id: string
        }
        Returns: string
      }
      request_account_deletion: { Args: never; Returns: Json }
      request_catalogue_race: { Args: { p_entry_id: string }; Returns: string }
      request_outing_weather_refresh: {
        Args: { p_outing_id: string }
        Returns: string
      }
      request_unlisted_race: {
        Args: { p_month?: string; p_name: string; p_website?: string }
        Returns: string
      }
      request_weather_refresh: {
        Args: { p_participant_race_id: string }
        Returns: string
      }
      reset_nutrition_milestone: {
        Args: { p_participant_race_id: string; p_stable_key: string }
        Returns: undefined
      }
      resolve_referral_code: {
        Args: { p_code: string }
        Returns: {
          code: string
          edition_slug: string
          edition_year: number
          event_name: string
          event_slug: string
          races: Json
        }[]
      }
      restore_community_content: {
        Args: { p_post_id?: string; p_thread_id?: string }
        Returns: undefined
      }
      restore_race_fact: {
        Args: { p_fact_id: string; p_note?: string }
        Returns: undefined
      }
      retire_race_fact: {
        Args: { p_fact_id: string; p_note?: string }
        Returns: undefined
      }
      revise_race_equipment: {
        Args: {
          p_condition: string
          p_detail: string
          p_fact_id: string
          p_label: string
          p_note?: string
          p_requirement: string
          p_trust_level: Database["public"]["Enums"]["trust_level"]
        }
        Returns: string
      }
      revise_race_fact: {
        Args: {
          p_fact_id: string
          p_note?: string
          p_trust_level: Database["public"]["Enums"]["trust_level"]
          p_unit: string
          p_value_number: number
          p_value_text: string
        }
        Returns: string
      }
      revoke_assistant_link: {
        Args: { p_assistant_id: string }
        Returns: undefined
      }
      revoke_organizer_brief_share: {
        Args: { p_edition_id: string }
        Returns: undefined
      }
      save_edition_equipment: {
        Args: {
          p_edition_id: string
          p_items: Json
          p_note?: string
          p_trust_level: Database["public"]["Enums"]["trust_level"]
        }
        Returns: number
      }
      save_event_site: {
        Args: {
          p_accent_color: string
          p_contact_email: string
          p_content?: Json
          p_edition_calendar?: Json
          p_edition_id?: string
          p_edition_registration_url?: string
          p_event_id: string
          p_heading_font: string
          p_program?: Json
          p_race_registration_urls?: Json
          p_sections: Json
        }
        Returns: undefined
      }
      save_nutrition_conditions: {
        Args: {
          p_caffeine_spread: string
          p_conditions: Json
          p_participant_race_id: string
        }
        Returns: undefined
      }
      save_nutrition_settings: {
        Args: {
          p_aid_buffer: boolean
          p_caffeine_total_mg: number
          p_carbs_g_per_hour: number
          p_engine_config_version: string
          p_engine_version: string
          p_hydration_ml_per_hour: number
          p_input_hash: string
          p_input_snapshot: Json
          p_participant_race_id: string
          p_placement_density: string
          p_placement_interval_minutes: number
          p_placement_mode: string
          p_sodium_mg_per_hour: number
          p_water_share_percent: number
        }
        Returns: string
      }
      save_outing_nutrition: {
        Args: {
          p_bladder_ml: number
          p_caffeine_total_mg: number
          p_carbs_g_per_hour: number
          p_engine_config_version: string
          p_engine_version: string
          p_flask_capacity_ml: number
          p_flask_count: number
          p_hydration_ml_per_hour: number
          p_input_hash: string
          p_input_snapshot: Json
          p_outing_id: string
          p_sodium_mg_per_hour: number
          p_user_product_ids: string[]
          p_water_share_percent: number
        }
        Returns: string
      }
      save_post_race_review: {
        Args: {
          p_actual_duration_seconds?: number
          p_assistance_feedback?: Database["public"]["Enums"]["feedback_rating"]
          p_change_text?: string
          p_equipment_feedback?: string
          p_helped_most?: string[]
          p_include_advanced: boolean
          p_nutrition_feedback?: Database["public"]["Enums"]["nutrition_feedback"]
          p_overall_feeling?: Database["public"]["Enums"]["overall_feeling"]
          p_participant_race_id: string
          p_plan_accuracy?: Database["public"]["Enums"]["plan_accuracy"]
          p_private_note?: string
          p_repeat_same_text?: string
          p_result_status: Database["public"]["Enums"]["result_status"]
        }
        Returns: string
      }
      search_events: {
        Args: { p_limit?: number; p_query: string }
        Returns: {
          city: string | null
          country_code: string | null
          created_at: string
          description: string | null
          id: string
          logo_url: string | null
          management_status: Database["public"]["Enums"]["management_status"]
          name: string
          official_website_url: string | null
          organization_id: string | null
          slug: string
          sport_type: Database["public"]["Enums"]["sport_type"]
          status: Database["public"]["Enums"]["record_status"]
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "events"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      search_race_catalogue: {
        Args: { p_limit?: number; p_query: string }
        Returns: {
          city: string
          country_code: string
          id: string
          name: string
          requested: boolean
          usual_month: number
          website_url: string
        }[]
      }
      send_assistance_nutrition: {
        Args: { p_assignment_id: string; p_labels: string[] }
        Returns: undefined
      }
      send_pluka_feedback: {
        Args: {
          p_areas?: string[]
          p_help?: Database["public"]["Enums"]["pluka_help_level"]
          p_participant_race_id: string
          p_text?: string
        }
        Returns: undefined
      }
      set_community_thread_category: {
        Args: {
          p_category: Database["public"]["Enums"]["community_category"]
          p_thread_id: string
        }
        Returns: undefined
      }
      set_community_useful: {
        Args: { p_post_id: string; p_thread_id: string; p_useful: boolean }
        Returns: number
      }
      set_event_site_image: {
        Args: { p_event_id: string; p_kind: string; p_path: string }
        Returns: undefined
      }
      set_event_site_status: {
        Args: {
          p_event_id: string
          p_status: Database["public"]["Enums"]["event_site_status"]
        }
        Returns: undefined
      }
      set_my_avatar_photo: { Args: { p_path: string }; Returns: string }
      set_nutrition_aid_drink: {
        Args: {
          p_participant_race_id: string
          p_race_waypoint_id: string
          p_use: boolean
        }
        Returns: undefined
      }
      set_nutrition_containers: {
        Args: {
          p_bladder_ml: number
          p_flask_capacity_ml: number
          p_flask_count: number
          p_participant_race_id: string
        }
        Returns: undefined
      }
      set_nutrition_milestone_items: {
        Args: {
          p_distance_km: number
          p_elapsed_seconds: number
          p_label: string
          p_participant_race_id: string
          p_quantities: number[]
          p_stable_key: string
          p_user_product_ids: string[]
        }
        Returns: undefined
      }
      set_nutrition_products: {
        Args: { p_participant_race_id: string; p_user_product_ids: string[] }
        Returns: undefined
      }
      set_nutrition_refill_point: {
        Args: {
          p_participant_race_id: string
          p_race_waypoint_id: string
          p_refill: boolean
        }
        Returns: undefined
      }
      set_nutrition_reserve: {
        Args: { p_participant_race_id: string; p_reserve_percent: number }
        Returns: undefined
      }
      set_nutrition_supply_point: {
        Args: {
          p_participant_race_id: string
          p_race_waypoint_id: string
          p_source: string
        }
        Returns: undefined
      }
      set_participant_aid_note: {
        Args: {
          p_kinds: string[]
          p_note: string
          p_participant_race_id: string
          p_race_waypoint_id: string
        }
        Returns: undefined
      }
      set_participant_withdrawn: {
        Args: { p_participant_race_id: string; p_withdrawn: boolean }
        Returns: undefined
      }
      set_preparation_ready: {
        Args: { p_participant_race_id: string; p_ready: boolean }
        Returns: undefined
      }
      set_purchase_checkout_reference: {
        Args: { p_purchase_id: string; p_reference: string }
        Returns: undefined
      }
      set_race_aid_station_items: {
        Args: { p_items: Json; p_race_waypoint_id: string }
        Returns: undefined
      }
      set_race_waypoints: {
        Args: { p_race_id: string; p_waypoints: Json }
        Returns: Json
      }
      set_source_public_download: {
        Args: { p_public: boolean; p_source_id: string }
        Returns: undefined
      }
      staff_change_role: {
        Args: {
          p_staff_role: Database["public"]["Enums"]["staff_role"]
          p_user_id: string
        }
        Returns: boolean
      }
      staff_invite: {
        Args: {
          p_email: string
          p_staff_role: Database["public"]["Enums"]["staff_role"]
        }
        Returns: string
      }
      staff_list_invitations: {
        Args: never
        Returns: {
          created_at: string
          email: string
          expires_at: string
          invitation_id: string
          send_failed: boolean
          sent_at: string
          staff_role: Database["public"]["Enums"]["staff_role"]
          status: Database["public"]["Enums"]["invitation_status"]
        }[]
      }
      staff_list_members: {
        Args: never
        Returns: {
          created_at: string
          email: string
          first_name: string
          last_name: string
          staff_role: Database["public"]["Enums"]["staff_role"]
          user_id: string
        }[]
      }
      staff_remove: { Args: { p_user_id: string }; Returns: undefined }
      staff_revoke_invitation: {
        Args: { p_invitation_id: string }
        Returns: undefined
      }
      start_race_pass_purchase: {
        Args: { p_participant_race_id: string; p_provider: string }
        Returns: {
          amount_minor: number
          currency: string
          product_key: string
          purchase_id: string
          reused: boolean
        }[]
      }
      submit_app_feedback: {
        Args: { p_body: string; p_kind: string; p_page: string }
        Returns: string
      }
      submit_contact_message: {
        Args: {
          p_body: string
          p_client_ip: string
          p_sender_email: string
          p_sender_name: string
          p_topic: string
        }
        Returns: string
      }
      submit_event_site_contact: {
        Args: {
          p_body: string
          p_client_ip: string
          p_race_slug: string
          p_sender_email: string
          p_sender_name: string
          p_slug: string
        }
        Returns: string
      }
      submit_presentation_request: {
        Args: {
          p_body: string
          p_client_ip: string
          p_contact_email: string
          p_contact_name: string
          p_event_date: string
          p_event_name: string
          p_expected_participants: string
        }
        Returns: string
      }
      update_outing: {
        Args: { p_outing: Json; p_outing_id: string; p_points: Json }
        Returns: undefined
      }
      validate_participant_import: {
        Args: { p_import_id: string; p_mapping: Json; p_rows: Json }
        Returns: undefined
      }
      withdraw_post_race_review: {
        Args: { p_participant_race_id: string }
        Returns: undefined
      }
      worker_analyze_change_impact: {
        Args: { p_change_event_id: string }
        Returns: number
      }
      worker_archive_message: {
        Args: { p_msg_id: number; p_queue: string }
        Returns: boolean
      }
      worker_ask_context: { Args: { p_message_id: string }; Returns: Json }
      worker_ask_personal_context: {
        Args: { p_message_id: string }
        Returns: Json
      }
      worker_backfill_geometry_elevation: {
        Args: {
          p_course_geometry_id: string
          p_elevation_gain_m: number
          p_elevation_loss_m: number
        }
        Returns: boolean
      }
      worker_begin_event_discovery: {
        Args: { p_discovery_id: string }
        Returns: string
      }
      worker_begin_race_discovery: {
        Args: { p_discovery_id: string }
        Returns: Json
      }
      worker_block_course_preprocessing: {
        Args: { p_course_geometry_id: string; p_issue: string }
        Returns: undefined
      }
      worker_claim_account_notice: {
        Args: { p_user: string }
        Returns: {
          attempt: number
          first_name: string
          purge_after: string
          recipient_email: string
          sendable: boolean
        }[]
      }
      worker_claim_billing_webhook: {
        Args: { p_id: string }
        Returns: {
          provider: string
          raw_body: string
          signature: string
        }[]
      }
      worker_claim_community_notice: {
        Args: { p_notice_id: string }
        Returns: {
          attempt: number
          excerpt: string
          first_name: string
          kind: string
          note: string
          post_id: string
          reason: Database["public"]["Enums"]["report_reason"]
          recipient_email: string
          sendable: boolean
          thread_id: string
          thread_title: string
        }[]
      }
      worker_claim_contact_message: {
        Args: { p_message_id: string }
        Returns: {
          attempt: number
          body: string
          sendable: boolean
          sender_email: string
          sender_name: string
          topic: string
        }[]
      }
      worker_claim_event_site_contact: {
        Args: { p_message_id: string }
        Returns: {
          attempt: number
          body: string
          event_name: string
          race_name: string
          recipient_email: string
          sendable: boolean
          sender_email: string
          sender_name: string
        }[]
      }
      worker_claim_ingestion_job: {
        Args: { p_idempotency_key: string }
        Returns: {
          attempts: number
          job_id: string
          max_attempts: number
          status: string
        }[]
      }
      worker_claim_notification: {
        Args: { p_delivery_id: string }
        Returns: {
          already_sent: boolean
          attempts: number
          change_category: Database["public"]["Enums"]["fact_category"]
          change_title: string
          delivery_id: string
          event_name: string
          idempotency_key: string
          locale: string
          max_attempts: number
          modules: string[]
          participant_race_id: string
          race_id: string
          race_name: string
          recipient_email: string
          recipient_first_name: string
          severity: Database["public"]["Enums"]["change_severity"]
        }[]
      }
      worker_claim_organization_invitation: {
        Args: { p_invitation_id: string; p_token_hash: string }
        Returns: {
          attempt: number
          email: string
          expires_at: string
          inviter_name: string
          organization_name: string
          role: Database["public"]["Enums"]["organization_member_role"]
          sendable: boolean
        }[]
      }
      worker_claim_participant_invitation: {
        Args: { p_invitation_id: string; p_token_hash: string }
        Returns: {
          attempt: number
          email: string
          event_name: string
          first_name: string
          included: boolean
          organization_name: string
          prepaid: boolean
          race_name: string
          race_start: string
          race_timezone: string
          reminder: boolean
          sendable: boolean
        }[]
      }
      worker_claim_presentation_request: {
        Args: { p_request_id: string }
        Returns: {
          attempt: number
          body: string
          contact_email: string
          contact_name: string
          event_date: string
          event_name: string
          expected_participants: string
          sendable: boolean
        }[]
      }
      worker_claim_race_request_notice: {
        Args: { p_notice_id: string }
        Returns: {
          attempt: number
          event_name: string
          first_name: string
          race_name: string
          recipient_email: string
          sendable: boolean
        }[]
      }
      worker_claim_staff_invitation: {
        Args: { p_invitation_id: string; p_token_hash: string }
        Returns: {
          attempt: number
          email: string
          expires_at: string
          inviter_name: string
          sendable: boolean
          staff_role: Database["public"]["Enums"]["staff_role"]
        }[]
      }
      worker_claim_start_change: {
        Args: { p_change_id: string }
        Returns: {
          attempt: number
          event_name: string
          first_name: string
          has_plan: boolean
          new_start_at: string
          new_wave_name: string
          participant_race_id: string
          previous_start_at: string
          previous_wave_name: string
          race_name: string
          recipient_email: string
          sendable: boolean
          timezone: string
        }[]
      }
      worker_complete_account_notice: {
        Args: { p_user: string }
        Returns: undefined
      }
      worker_complete_community_notice: {
        Args: { p_notice_id: string }
        Returns: undefined
      }
      worker_complete_contact_message: {
        Args: { p_message_id: string }
        Returns: undefined
      }
      worker_complete_event_discovery: {
        Args: {
          p_discovery_id: string
          p_discovery_version: string
          p_final_url: string
          p_inventory: Json
          p_pages_read: number
        }
        Returns: undefined
      }
      worker_complete_event_site_contact: {
        Args: { p_message_id: string }
        Returns: undefined
      }
      worker_complete_extraction_run: {
        Args: {
          p_input_tokens: number
          p_latency_ms: number
          p_output_json: Json
          p_output_tokens: number
          p_run_id: string
        }
        Returns: undefined
      }
      worker_complete_notification: {
        Args: {
          p_delivery_id: string
          p_provider: string
          p_provider_message_id: string
          p_template_version: string
        }
        Returns: undefined
      }
      worker_complete_organization_invitation: {
        Args: { p_invitation_id: string }
        Returns: undefined
      }
      worker_complete_parse_run: {
        Args: {
          p_blocks: Json
          p_chunker_version: string
          p_chunks: Json
          p_run_id: string
          p_snapshot_id: string
        }
        Returns: number
      }
      worker_complete_participant_invitation: {
        Args: { p_invitation_id: string }
        Returns: undefined
      }
      worker_complete_presentation_request: {
        Args: { p_request_id: string }
        Returns: undefined
      }
      worker_complete_race_discovery: {
        Args: {
          p_discovery_id: string
          p_input_hash: string
          p_model: string
          p_pages_read: number
          p_prompt_version: string
          p_proposal: Json
        }
        Returns: undefined
      }
      worker_complete_race_request_notice: {
        Args: { p_notice_id: string }
        Returns: undefined
      }
      worker_complete_staff_invitation: {
        Args: { p_invitation_id: string }
        Returns: undefined
      }
      worker_complete_start_change: {
        Args: { p_change_id: string }
        Returns: undefined
      }
      worker_course_preprocessing_input: {
        Args: { p_race_id: string }
        Returns: Json
      }
      worker_dispatch_outbox: { Args: { p_limit?: number }; Returns: number }
      worker_fail_account_notice: {
        Args: { p_abandon: boolean; p_error: string; p_user: string }
        Returns: undefined
      }
      worker_fail_community_notice: {
        Args: { p_abandon: boolean; p_error: string; p_notice_id: string }
        Returns: undefined
      }
      worker_fail_contact_message: {
        Args: { p_abandon: boolean; p_error: string; p_message_id: string }
        Returns: number
      }
      worker_fail_event_discovery: {
        Args: { p_discovery_id: string; p_error_code: string }
        Returns: undefined
      }
      worker_fail_event_site_contact: {
        Args: { p_abandon: boolean; p_error: string; p_message_id: string }
        Returns: number
      }
      worker_fail_extraction_run: {
        Args: { p_error: string; p_error_code: string; p_run_id: string }
        Returns: undefined
      }
      worker_fail_ingestion_job: {
        Args: { p_error: string; p_idempotency_key: string }
        Returns: string
      }
      worker_fail_notification: {
        Args: { p_delivery_id: string; p_error: string }
        Returns: string
      }
      worker_fail_organization_invitation: {
        Args: { p_error: string; p_invitation_id: string }
        Returns: number
      }
      worker_fail_parse_run: {
        Args: { p_error: string; p_run_id: string }
        Returns: undefined
      }
      worker_fail_participant_invitation: {
        Args: { p_error: string; p_invitation_id: string }
        Returns: number
      }
      worker_fail_presentation_request: {
        Args: { p_abandon: boolean; p_error: string; p_request_id: string }
        Returns: number
      }
      worker_fail_race_discovery: {
        Args: { p_discovery_id: string; p_error_code: string }
        Returns: undefined
      }
      worker_fail_race_request_notice: {
        Args: { p_abandon: boolean; p_error: string; p_notice_id: string }
        Returns: undefined
      }
      worker_fail_staff_invitation: {
        Args: { p_error: string; p_invitation_id: string }
        Returns: number
      }
      worker_fail_start_change: {
        Args: { p_abandon: boolean; p_change_id: string; p_error: string }
        Returns: undefined
      }
      worker_mark_source_failed: {
        Args: { p_source_id: string }
        Returns: undefined
      }
      worker_outing_trace_positions: {
        Args: { p_distances_km: number[]; p_outing_id: string }
        Returns: {
          altitude_m: number
          distance_km: number
          latitude: number
          longitude: number
        }[]
      }
      worker_persist_course_micro_segments: {
        Args: {
          p_course_geometry_id: string
          p_micro_segments: Json
          p_preprocessing_version: string
          p_warnings?: Json
        }
        Returns: number
      }
      worker_persist_race_geometry: {
        Args: {
          p_elevation_gain_m: number
          p_elevation_loss_m: number
          p_geometry_ewkt: string
          p_idempotency_key: string
          p_length_m: number
          p_point_count: number
          p_processor_version: string
          p_race_id: string
          p_source_snapshot_id: string
        }
        Returns: string
      }
      worker_race_course_source: { Args: { p_race_id: string }; Returns: Json }
      worker_race_intelligence_input: {
        Args: { p_race_id: string }
        Returns: Json
      }
      worker_read_blocks: {
        Args: { p_snapshot_id: string }
        Returns: {
          block_index: number
          block_type: string
          content: string
          content_hash: string
          heading: string
          locator: Json
          page_number: number
          section_path: Json
        }[]
      }
      worker_read_candidate_evidence: {
        Args: { p_candidate_id: string }
        Returns: {
          block_content: string
          block_index: number
          chunk_index: number
          excerpt: string
          is_primary: boolean
          locator: Json
          page_number: number
          section_path: Json
        }[]
      }
      worker_read_candidates: {
        Args: { p_snapshot_id: string }
        Returns: {
          candidate_id: string
          category: Database["public"]["Enums"]["fact_category"]
          confidence_label: string
          engine_version: string
          fact_key: string
          matched_fact_id: string
          model: string
          notes: string
          origin: string
          parse_run_id: string
          prompt_version: string
          provider: string
          race_id: string
          run_id: string
          status: string
          unit: string
          value_json: Json
          value_number: number
          value_text: string
        }[]
      }
      worker_read_change_impacts: {
        Args: { p_change_event_id: string }
        Returns: {
          created_at: string
          impacted_module: string
          participant_race_id: string
          status: Database["public"]["Enums"]["change_impact_status"]
        }[]
      }
      worker_read_chunk_links: {
        Args: { p_snapshot_id: string }
        Returns: {
          block_index: number
          chunk_index: number
          sort_order: number
        }[]
      }
      worker_read_extraction_runs: {
        Args: { p_snapshot_id: string }
        Returns: {
          completed_at: string
          engine_version: string
          error_code: string
          input_tokens: number
          model: string
          output_tokens: number
          parent_run_id: string
          prompt_version: string
          provider: string
          run_id: string
          schema_version: string
          started_at: string
          status: string
        }[]
      }
      worker_read_notifications: {
        Args: { p_change_event_id: string }
        Returns: {
          attempts: number
          delivery_id: string
          last_error: string
          participant_race_id: string
          provider: string
          status: string
          template_version: string
        }[]
      }
      worker_read_parse_output: {
        Args: { p_parse_run_id: string }
        Returns: {
          blocks: Json
          chunks: Json
        }[]
      }
      worker_read_queue: {
        Args: { p_count: number; p_queue: string; p_visibility_seconds: number }
        Returns: {
          message: Json
          msg_id: number
          read_ct: number
        }[]
      }
      worker_read_runs: {
        Args: { p_snapshot_id: string }
        Returns: {
          chunker_version: string
          completed_at: string
          parser_version: string
          run_id: string
          started_at: string
          status: string
        }[]
      }
      worker_read_source_races: {
        Args: { p_snapshot_id: string }
        Returns: {
          race_id: string
          race_name: string
        }[]
      }
      worker_record_ask_answer: {
        Args: {
          p_ai_model: string
          p_citations: Json
          p_content: string
          p_input_tokens: number
          p_message_id: string
          p_output_tokens: number
          p_prompt_version: string
          p_status: string
          p_theme: string
        }
        Returns: Json
      }
      worker_record_fact_candidates: {
        Args: {
          p_candidates: Json
          p_parse_run_id: string
          p_run_id: string
          p_snapshot_id: string
        }
        Returns: number
      }
      worker_record_outing_weather_run: {
        Args: { p_periods: Json; p_points: Json; p_run: Json }
        Returns: string
      }
      worker_record_race_intelligence_failure: {
        Args: {
          p_algorithm_version: string
          p_config_version: string
          p_failure_code: string
          p_mode: Database["public"]["Enums"]["race_intelligence_mode"]
          p_race_id: string
        }
        Returns: string
      }
      worker_record_race_intelligence_run: {
        Args: { p_members: Json; p_race_id: string; p_run: Json }
        Returns: Json
      }
      worker_record_source_snapshot: {
        Args: {
          p_content_hash: string
          p_content_type: string
          p_final_url: string
          p_http_status: number
          p_size_bytes: number
          p_source_id: string
          p_storage_path: string
        }
        Returns: {
          created: boolean
          snapshot_id: string
        }[]
      }
      worker_record_weather_run: {
        Args: { p_periods: Json; p_points: Json; p_run: Json }
        Returns: string
      }
      worker_save_weather_series: { Args: { p_rows: Json }; Returns: number }
      worker_settle_billing_webhook: {
        Args: { p_id: string; p_result: string; p_status: string }
        Returns: undefined
      }
      worker_source_content_hashes: {
        Args: { p_source_id: string }
        Returns: {
          content_hash: string
        }[]
      }
      worker_start_extraction_run: {
        Args: {
          p_engine_version: string
          p_input_hash: string
          p_model: string
          p_parse_run_id: string
          p_prompt_version: string
          p_provider: string
          p_schema_version: string
          p_snapshot_id: string
        }
        Returns: {
          already_completed: boolean
          run_id: string
        }[]
      }
      worker_start_parse_run: {
        Args: {
          p_chunker_version: string
          p_input_hash: string
          p_parser_version: string
          p_snapshot_id: string
        }
        Returns: {
          already_completed: boolean
          run_id: string
        }[]
      }
      worker_weather_outing: { Args: { p_outing_id: string }; Returns: Json }
      worker_weather_race_plan: {
        Args: { p_race_plan_id: string }
        Returns: Json
      }
      worker_weather_series: {
        Args: {
          p_provider_config_version: string
          p_race_waypoint_ids: string[]
        }
        Returns: {
          elevation_m: number
          fetched_at: string
          latitude: number
          longitude: number
          provider_model: string
          race_waypoint_id: string
          series: Json
          window_end: string
          window_start: string
        }[]
      }
    }
    Enums: {
      assistance_item_type:
        | "bag"
        | "equipment"
        | "nutrition"
        | "instruction"
        | "other"
      assistance_status: "to_define" | "autonomous" | "enabled"
      assistant_status: "active" | "inactive"
      attention_level: "todo" | "verify" | "know"
      bag_item_type: "equipment" | "nutrition" | "free_text"
      bag_type: "start" | "drop_bag" | "assistance" | "finish" | "other"
      change_impact_status: "pending" | "seen" | "reviewed" | "not_applicable"
      change_severity: "info" | "important" | "critical"
      community_category:
        | "preparation"
        | "race"
        | "logistics"
        | "equipment_nutrition"
        | "assistance"
        | "review"
        | "other"
      community_content_status: "published" | "hidden" | "deleted"
      condition_range_source:
        | "manual"
        | "weather_proposal"
        | "strategy_template"
      condition_source: "weather" | "astronomy"
      course_preprocessing_status: "pending" | "completed" | "blocked"
      coverage_label: "limited" | "partial" | "good"
      cutoff_basis: "arrival" | "departure"
      cutoff_margin_status: "comfortable" | "watch" | "critical" | "beyond"
      cutoff_type: "hard" | "soft"
      detected_condition_type:
        | "heat"
        | "cold"
        | "cold_wind"
        | "rain"
        | "night"
        | "other"
      dispersion_label: "low" | "medium" | "high"
      edition_status:
        | "draft"
        | "published"
        | "completed"
        | "cancelled"
        | "archived"
      enrichment_match_status:
        | "pending"
        | "matched"
        | "review"
        | "unmatched"
        | "ignored"
      enrichment_provider: "itra" | "utmb"
      entitlement_kind: "race_pass" | "plus" | "organizer_included"
      entitlement_scope_type: "global" | "participant_race"
      entitlement_source:
        | "checkout"
        | "organization"
        | "admin"
        | "promo"
        | "purchase"
        | "subscription"
        | "beta"
        | "support"
        | "migration"
        | "promotion"
        | "partner_sale"
      entitlement_status: "active" | "expired" | "revoked" | "pending"
      equipment_category:
        | "mandatory_safety"
        | "clothing"
        | "hydration"
        | "nutrition"
        | "electronics"
        | "navigation"
        | "accessory"
        | "other"
      equipment_origin:
        | "official_requirement"
        | "personal"
        | "pluka_suggestion"
        | "conditions"
      equipment_status: "planned" | "packed" | "missing" | "not_needed"
      event_site_moment: "before" | "during" | "after"
      event_site_status: "draft" | "published" | "suspended"
      fact_category:
        | "general"
        | "start"
        | "bib"
        | "course"
        | "gpx"
        | "aid"
        | "cutoff"
        | "equipment"
        | "assistance"
        | "bag"
        | "transport"
        | "safety"
        | "withdrawal"
        | "rules"
        | "contact"
        | "weather"
        | "other"
      fact_workflow_status:
        | "draft"
        | "validated"
        | "published"
        | "rejected"
        | "superseded"
      feedback_rating: "worked" | "partial" | "failed" | "not_used"
      gear_category:
        | "clothing"
        | "lighting"
        | "safety"
        | "hydration"
        | "nutrition"
        | "carrying"
        | "electronics"
        | "care"
        | "other"
      import_row_status: "pending" | "valid" | "error" | "imported" | "skipped"
      import_status:
        | "uploaded"
        | "mapping"
        | "validating"
        | "imported"
        | "failed"
      invitation_status:
        | "pending"
        | "sent"
        | "opened"
        | "activated"
        | "expired"
        | "revoked"
      long_distance_experience:
        | "none"
        | "up_to_30k"
        | "30_60k"
        | "60_100k"
        | "100k_plus"
      management_status: "community" | "pluka_managed" | "organizer_managed"
      message_role: "user" | "assistant" | "system"
      notice_severity: "info" | "important" | "critical"
      notice_type:
        | "information"
        | "safety"
        | "equipment"
        | "weather"
        | "route_change"
        | "start_change"
        | "transport"
        | "cancellation"
        | "other"
      nutrition_action: "consume" | "refill" | "carry"
      nutrition_condition_type: "hot" | "cold" | "night"
      nutrition_feedback: "adapted" | "adjust" | "not_followed"
      nutrition_product_category:
        | "gel"
        | "drink"
        | "bar"
        | "chew"
        | "solid"
        | "salty"
        | "generic_aid"
        | "other"
        | "puree"
        | "capsule"
        | "electrolyte"
      nutrition_product_status: "draft" | "validated" | "archived"
      nutrition_recalculation_status: "proposed" | "applied" | "rejected"
      nutrition_texture: "gel" | "liquid" | "semi_liquid" | "solid" | "chewy"
      nutrition_waypoint_origin:
        | "plan_waypoint"
        | "outing_waypoint"
        | "generated_checkpoint"
        | "manual"
      organization_member_role: "owner" | "admin" | "editor" | "viewer"
      organization_status: "prospect" | "active" | "suspended" | "archived"
      outing_point_type:
        | "start"
        | "water"
        | "aid"
        | "summit"
        | "pass"
        | "other"
        | "finish"
      outing_status:
        | "draft"
        | "planned"
        | "completed"
        | "cancelled"
        | "archived"
      overall_feeling: "very_good" | "good" | "difficult" | "very_difficult"
      participant_race_status:
        | "active"
        | "finished"
        | "dns"
        | "dnf"
        | "archived"
      plan_accuracy: "realistic" | "optimistic" | "prudent" | "not_relevant"
      plan_dependency_type:
        | "course_fact"
        | "cutoff"
        | "equipment"
        | "assistance"
        | "waypoint"
        | "rule"
        | "other"
      plan_status: "active" | "superseded" | "archived"
      plan_stop_origin: "default" | "manual"
      platform_role: "user" | "pluka_admin"
      pluka_help_level: "a_lot" | "a_little" | "not_really"
      preparation_state: "to_prepare" | "preparing" | "ready"
      profile_comfort: "low" | "medium" | "high"
      proposal_status: "pending" | "applied" | "dismissed" | "expired"
      proposal_target_module: "nutrition" | "preparation"
      purchase_status: "pending" | "paid" | "refunded" | "failed" | "cancelled"
      race_intelligence_mode: "demo" | "beta" | "production"
      race_intelligence_status: "queued" | "running" | "completed" | "failed"
      race_status:
        | "draft"
        | "published"
        | "completed"
        | "cancelled"
        | "archived"
      race_visibility: "private" | "unlisted" | "public"
      reaction_type: "useful"
      record_status: "draft" | "published" | "archived"
      registration_source:
        | "direct"
        | "organizer_import"
        | "organizer_invitation"
        | "admin"
      report_reason: "spam" | "abuse" | "misinformation" | "privacy" | "other"
      report_status: "open" | "reviewed" | "resolved" | "dismissed"
      requirement_type: "mandatory" | "conditional" | "recommended"
      result_status: "finisher" | "dnf" | "cutoff" | "dns"
      segment_type: "official_section" | "computed_section" | "weather_virtual"
      sensitivity_label: "normal" | "watch" | "high"
      source_status: "uploaded" | "processing" | "ready" | "failed" | "archived"
      source_type: "url" | "pdf" | "gpx" | "file" | "manual" | "organizer_input"
      sport_type: "trail" | "road_running" | "cycling" | "triathlon" | "other"
      staff_role: "super_admin" | "admin" | "support"
      task_origin:
        | "personal"
        | "pluka"
        | "official_change"
        | "nutrition"
        | "conditions"
      template_type: "nutrition_strategy" | "bag" | "preparation" | "other"
      trust_level: "community" | "pluka_validated" | "official"
      waypoint_type:
        | "start"
        | "aid_station"
        | "water"
        | "checkpoint"
        | "cutoff"
        | "assistance"
        | "summit"
        | "pass"
        | "finish"
        | "other"
      weather_run_completeness: "unknown" | "complete" | "partial"
      weather_run_status: "active" | "stale" | "failed"
      weather_scope: "race_plan" | "outing"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      assistance_item_type: [
        "bag",
        "equipment",
        "nutrition",
        "instruction",
        "other",
      ],
      assistance_status: ["to_define", "autonomous", "enabled"],
      assistant_status: ["active", "inactive"],
      attention_level: ["todo", "verify", "know"],
      bag_item_type: ["equipment", "nutrition", "free_text"],
      bag_type: ["start", "drop_bag", "assistance", "finish", "other"],
      change_impact_status: ["pending", "seen", "reviewed", "not_applicable"],
      change_severity: ["info", "important", "critical"],
      community_category: [
        "preparation",
        "race",
        "logistics",
        "equipment_nutrition",
        "assistance",
        "review",
        "other",
      ],
      community_content_status: ["published", "hidden", "deleted"],
      condition_range_source: [
        "manual",
        "weather_proposal",
        "strategy_template",
      ],
      condition_source: ["weather", "astronomy"],
      course_preprocessing_status: ["pending", "completed", "blocked"],
      coverage_label: ["limited", "partial", "good"],
      cutoff_basis: ["arrival", "departure"],
      cutoff_margin_status: ["comfortable", "watch", "critical", "beyond"],
      cutoff_type: ["hard", "soft"],
      detected_condition_type: [
        "heat",
        "cold",
        "cold_wind",
        "rain",
        "night",
        "other",
      ],
      dispersion_label: ["low", "medium", "high"],
      edition_status: [
        "draft",
        "published",
        "completed",
        "cancelled",
        "archived",
      ],
      enrichment_match_status: [
        "pending",
        "matched",
        "review",
        "unmatched",
        "ignored",
      ],
      enrichment_provider: ["itra", "utmb"],
      entitlement_kind: ["race_pass", "plus", "organizer_included"],
      entitlement_scope_type: ["global", "participant_race"],
      entitlement_source: [
        "checkout",
        "organization",
        "admin",
        "promo",
        "purchase",
        "subscription",
        "beta",
        "support",
        "migration",
        "promotion",
        "partner_sale",
      ],
      entitlement_status: ["active", "expired", "revoked", "pending"],
      equipment_category: [
        "mandatory_safety",
        "clothing",
        "hydration",
        "nutrition",
        "electronics",
        "navigation",
        "accessory",
        "other",
      ],
      equipment_origin: [
        "official_requirement",
        "personal",
        "pluka_suggestion",
        "conditions",
      ],
      equipment_status: ["planned", "packed", "missing", "not_needed"],
      event_site_moment: ["before", "during", "after"],
      event_site_status: ["draft", "published", "suspended"],
      fact_category: [
        "general",
        "start",
        "bib",
        "course",
        "gpx",
        "aid",
        "cutoff",
        "equipment",
        "assistance",
        "bag",
        "transport",
        "safety",
        "withdrawal",
        "rules",
        "contact",
        "weather",
        "other",
      ],
      fact_workflow_status: [
        "draft",
        "validated",
        "published",
        "rejected",
        "superseded",
      ],
      feedback_rating: ["worked", "partial", "failed", "not_used"],
      gear_category: [
        "clothing",
        "lighting",
        "safety",
        "hydration",
        "nutrition",
        "carrying",
        "electronics",
        "care",
        "other",
      ],
      import_row_status: ["pending", "valid", "error", "imported", "skipped"],
      import_status: [
        "uploaded",
        "mapping",
        "validating",
        "imported",
        "failed",
      ],
      invitation_status: [
        "pending",
        "sent",
        "opened",
        "activated",
        "expired",
        "revoked",
      ],
      long_distance_experience: [
        "none",
        "up_to_30k",
        "30_60k",
        "60_100k",
        "100k_plus",
      ],
      management_status: ["community", "pluka_managed", "organizer_managed"],
      message_role: ["user", "assistant", "system"],
      notice_severity: ["info", "important", "critical"],
      notice_type: [
        "information",
        "safety",
        "equipment",
        "weather",
        "route_change",
        "start_change",
        "transport",
        "cancellation",
        "other",
      ],
      nutrition_action: ["consume", "refill", "carry"],
      nutrition_condition_type: ["hot", "cold", "night"],
      nutrition_feedback: ["adapted", "adjust", "not_followed"],
      nutrition_product_category: [
        "gel",
        "drink",
        "bar",
        "chew",
        "solid",
        "salty",
        "generic_aid",
        "other",
        "puree",
        "capsule",
        "electrolyte",
      ],
      nutrition_product_status: ["draft", "validated", "archived"],
      nutrition_recalculation_status: ["proposed", "applied", "rejected"],
      nutrition_texture: ["gel", "liquid", "semi_liquid", "solid", "chewy"],
      nutrition_waypoint_origin: [
        "plan_waypoint",
        "outing_waypoint",
        "generated_checkpoint",
        "manual",
      ],
      organization_member_role: ["owner", "admin", "editor", "viewer"],
      organization_status: ["prospect", "active", "suspended", "archived"],
      outing_point_type: [
        "start",
        "water",
        "aid",
        "summit",
        "pass",
        "other",
        "finish",
      ],
      outing_status: ["draft", "planned", "completed", "cancelled", "archived"],
      overall_feeling: ["very_good", "good", "difficult", "very_difficult"],
      participant_race_status: ["active", "finished", "dns", "dnf", "archived"],
      plan_accuracy: ["realistic", "optimistic", "prudent", "not_relevant"],
      plan_dependency_type: [
        "course_fact",
        "cutoff",
        "equipment",
        "assistance",
        "waypoint",
        "rule",
        "other",
      ],
      plan_status: ["active", "superseded", "archived"],
      plan_stop_origin: ["default", "manual"],
      platform_role: ["user", "pluka_admin"],
      pluka_help_level: ["a_lot", "a_little", "not_really"],
      preparation_state: ["to_prepare", "preparing", "ready"],
      profile_comfort: ["low", "medium", "high"],
      proposal_status: ["pending", "applied", "dismissed", "expired"],
      proposal_target_module: ["nutrition", "preparation"],
      purchase_status: ["pending", "paid", "refunded", "failed", "cancelled"],
      race_intelligence_mode: ["demo", "beta", "production"],
      race_intelligence_status: ["queued", "running", "completed", "failed"],
      race_status: ["draft", "published", "completed", "cancelled", "archived"],
      race_visibility: ["private", "unlisted", "public"],
      reaction_type: ["useful"],
      record_status: ["draft", "published", "archived"],
      registration_source: [
        "direct",
        "organizer_import",
        "organizer_invitation",
        "admin",
      ],
      report_reason: ["spam", "abuse", "misinformation", "privacy", "other"],
      report_status: ["open", "reviewed", "resolved", "dismissed"],
      requirement_type: ["mandatory", "conditional", "recommended"],
      result_status: ["finisher", "dnf", "cutoff", "dns"],
      segment_type: ["official_section", "computed_section", "weather_virtual"],
      sensitivity_label: ["normal", "watch", "high"],
      source_status: ["uploaded", "processing", "ready", "failed", "archived"],
      source_type: ["url", "pdf", "gpx", "file", "manual", "organizer_input"],
      sport_type: ["trail", "road_running", "cycling", "triathlon", "other"],
      staff_role: ["super_admin", "admin", "support"],
      task_origin: [
        "personal",
        "pluka",
        "official_change",
        "nutrition",
        "conditions",
      ],
      template_type: ["nutrition_strategy", "bag", "preparation", "other"],
      trust_level: ["community", "pluka_validated", "official"],
      waypoint_type: [
        "start",
        "aid_station",
        "water",
        "checkpoint",
        "cutoff",
        "assistance",
        "summit",
        "pass",
        "finish",
        "other",
      ],
      weather_run_completeness: ["unknown", "complete", "partial"],
      weather_run_status: ["active", "stale", "failed"],
      weather_scope: ["race_plan", "outing"],
    },
  },
} as const

