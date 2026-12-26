export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: { extensions?: Json; operationName?: string; query?: string; variables?: Json };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      administrators: {
        Row: {
          added_at: string;
          note: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          added_at?: string;
          note?: string | null;
          user_id: string;
        };
        Update: {
          added_at?: string;
          note?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "administrators_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "administrators_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "public_profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      collection_items: {
        Row: {
          added_at: string;
          collection_id: string;
          hidden: boolean;
          item_id: string;
          position: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          added_at?: string;
          collection_id: string;
          hidden?: boolean;
          item_id: string;
          position?: number;
          user_id?: string;
        };
        Update: {
          added_at?: string;
          collection_id?: string;
          hidden?: boolean;
          item_id?: string;
          position?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "collection_items_collection_id_user_id_fkey";
            columns: ["collection_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "collections";
            referencedColumns: ["id", "user_id"];
          },
          {
            foreignKeyName: "collection_items_item_id_user_id_fkey";
            columns: ["item_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "items";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      collections: {
        Row: {
          changed_at: string;
          cover_height: number | null;
          cover_item_id: string | null;
          cover_mime: string | null;
          cover_path: string | null;
          cover_publication_id: string | null;
          cover_width: number | null;
          created_at: string;
          description: string | null;
          id: string;
          kind: string;
          name: string;
          published_at: string | null;
          revision: number;
          rules: Json | null;
          search_text: string;
          slug: string;
          updated_at: string;
          user_id: string;
          visibility: string;
        };
        ComputedFields: never;
        Insert: {
          changed_at?: string;
          cover_height?: number | null;
          cover_item_id?: string | null;
          cover_mime?: string | null;
          cover_path?: string | null;
          cover_publication_id?: string | null;
          cover_width?: number | null;
          created_at?: string;
          description?: string | null;
          id?: string;
          kind?: string;
          name: string;
          published_at?: string | null;
          revision?: number;
          rules?: Json | null;
          search_text?: never;
          slug?: string;
          updated_at?: string;
          user_id?: string;
          visibility?: string;
        };
        Update: {
          changed_at?: string;
          cover_height?: number | null;
          cover_item_id?: string | null;
          cover_mime?: string | null;
          cover_path?: string | null;
          cover_publication_id?: string | null;
          cover_width?: number | null;
          created_at?: string;
          description?: string | null;
          id?: string;
          kind?: string;
          name?: string;
          published_at?: string | null;
          revision?: number;
          rules?: Json | null;
          search_text?: never;
          slug?: string;
          updated_at?: string;
          user_id?: string;
          visibility?: string;
        };
        Relationships: [
          {
            foreignKeyName: "collections_cover_item_fk";
            columns: ["cover_item_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "items";
            referencedColumns: ["id", "user_id"];
          },
          {
            foreignKeyName: "collections_cover_publication_id_fkey";
            columns: ["cover_publication_id"];
            isOneToOne: false;
            referencedRelation: "following_recommendations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "collections_cover_publication_id_fkey";
            columns: ["cover_publication_id"];
            isOneToOne: false;
            referencedRelation: "own_map_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "collections_cover_publication_id_fkey";
            columns: ["cover_publication_id"];
            isOneToOne: false;
            referencedRelation: "public_map_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "collections_cover_publication_id_fkey";
            columns: ["cover_publication_id"];
            isOneToOne: false;
            referencedRelation: "public_places";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "collections_cover_publication_id_fkey";
            columns: ["cover_publication_id"];
            isOneToOne: false;
            referencedRelation: "public_recommendations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "collections_cover_publication_id_fkey";
            columns: ["cover_publication_id"];
            isOneToOne: false;
            referencedRelation: "publications";
            referencedColumns: ["id"];
          },
        ];
      };
      community_maps: {
        Row: {
          category: string;
          cover_height: number | null;
          cover_mime: string | null;
          cover_path: string | null;
          cover_publication_id: string | null;
          cover_width: number | null;
          created_at: string;
          description: string | null;
          destination: string | null;
          destination_keys: string[];
          id: string;
          published_at: string | null;
          revision: number;
          slug: string;
          status: string;
          title: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          category: string;
          cover_height?: number | null;
          cover_mime?: string | null;
          cover_path?: string | null;
          cover_publication_id?: string | null;
          cover_width?: number | null;
          created_at?: string;
          description?: string | null;
          destination?: string | null;
          destination_keys?: never;
          id?: string;
          published_at?: string | null;
          revision?: number;
          slug?: string;
          status?: string;
          title: string;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          category?: string;
          cover_height?: number | null;
          cover_mime?: string | null;
          cover_path?: string | null;
          cover_publication_id?: string | null;
          cover_width?: number | null;
          created_at?: string;
          description?: string | null;
          destination?: string | null;
          destination_keys?: never;
          id?: string;
          published_at?: string | null;
          revision?: number;
          slug?: string;
          status?: string;
          title?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "community_maps_cover_publication_id_fkey";
            columns: ["cover_publication_id"];
            isOneToOne: false;
            referencedRelation: "following_recommendations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "community_maps_cover_publication_id_fkey";
            columns: ["cover_publication_id"];
            isOneToOne: false;
            referencedRelation: "own_map_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "community_maps_cover_publication_id_fkey";
            columns: ["cover_publication_id"];
            isOneToOne: false;
            referencedRelation: "public_map_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "community_maps_cover_publication_id_fkey";
            columns: ["cover_publication_id"];
            isOneToOne: false;
            referencedRelation: "public_places";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "community_maps_cover_publication_id_fkey";
            columns: ["cover_publication_id"];
            isOneToOne: false;
            referencedRelation: "public_recommendations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "community_maps_cover_publication_id_fkey";
            columns: ["cover_publication_id"];
            isOneToOne: false;
            referencedRelation: "publications";
            referencedColumns: ["id"];
          },
        ];
      };
      follows: {
        Row: {
          created_at: string;
          followed_id: string;
          follower_id: string;
          id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          followed_id: string;
          follower_id?: string;
          id?: string;
        };
        Update: {
          created_at?: string;
          followed_id?: string;
          follower_id?: string;
          id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "follows_followed_id_fkey";
            columns: ["followed_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "follows_followed_id_fkey";
            columns: ["followed_id"];
            isOneToOne: false;
            referencedRelation: "public_profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "follows_follower_id_fkey";
            columns: ["follower_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "follows_follower_id_fkey";
            columns: ["follower_id"];
            isOneToOne: false;
            referencedRelation: "public_profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      guide_entries: {
        Row: {
          created_at: string;
          guide_id: string;
          id: string;
          note: string | null;
          position: number;
          publication_id: string | null;
          section_id: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          guide_id: string;
          id: string;
          note?: string | null;
          position: number;
          publication_id?: string | null;
          section_id?: string | null;
          user_id: string;
        };
        Update: {
          created_at?: string;
          guide_id?: string;
          id?: string;
          note?: string | null;
          position?: number;
          publication_id?: string | null;
          section_id?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "guide_entries_guide_id_user_id_fkey";
            columns: ["guide_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "collections";
            referencedColumns: ["id", "user_id"];
          },
          {
            foreignKeyName: "guide_entries_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "following_recommendations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guide_entries_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "own_map_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guide_entries_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "public_map_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guide_entries_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "public_places";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guide_entries_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "public_recommendations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guide_entries_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "publications";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guide_entries_section_in_guide";
            columns: ["section_id", "guide_id"];
            isOneToOne: false;
            referencedRelation: "guide_sections";
            referencedColumns: ["id", "guide_id"];
          },
          {
            foreignKeyName: "guide_entries_section_in_guide";
            columns: ["section_id", "guide_id"];
            isOneToOne: false;
            referencedRelation: "public_guide_sections";
            referencedColumns: ["id", "guide_id"];
          },
        ];
      };
      guide_sections: {
        Row: {
          created_at: string;
          description: string | null;
          guide_id: string;
          id: string;
          position: number;
          title: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          description?: string | null;
          guide_id: string;
          id: string;
          position: number;
          title: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          guide_id?: string;
          id?: string;
          position?: number;
          title?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "guide_sections_guide_id_user_id_fkey";
            columns: ["guide_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "collections";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      item_assets: {
        Row: {
          byte_size: number | null;
          created_at: string;
          file_name: string | null;
          height: number | null;
          id: string;
          item_id: string;
          kind: string;
          mime_type: string;
          storage_path: string;
          user_id: string;
          width: number | null;
        };
        ComputedFields: never;
        Insert: {
          byte_size?: number | null;
          created_at?: string;
          file_name?: string | null;
          height?: number | null;
          id?: string;
          item_id: string;
          kind: string;
          mime_type: string;
          storage_path: string;
          user_id?: string;
          width?: number | null;
        };
        Update: {
          byte_size?: number | null;
          created_at?: string;
          file_name?: string | null;
          height?: number | null;
          id?: string;
          item_id?: string;
          kind?: string;
          mime_type?: string;
          storage_path?: string;
          user_id?: string;
          width?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "item_assets_item_id_user_id_fkey";
            columns: ["item_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "items";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      item_extracts: {
        Row: {
          by_hand: boolean;
          content: string;
          created_at: string;
          item_id: string;
          kind: string;
          source_url: string | null;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          by_hand?: boolean;
          content: string;
          created_at?: string;
          item_id: string;
          kind: string;
          source_url?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          by_hand?: boolean;
          content?: string;
          created_at?: string;
          item_id?: string;
          kind?: string;
          source_url?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "item_extracts_item_fk";
            columns: ["item_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "items";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      item_notes: {
        Row: {
          about: Json | null;
          ai: Json | null;
          created_at: string;
          item_id: string;
          page: Json | null;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          about?: Json | null;
          ai?: Json | null;
          created_at?: string;
          item_id: string;
          page?: Json | null;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          about?: Json | null;
          ai?: Json | null;
          created_at?: string;
          item_id?: string;
          page?: Json | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "item_notes_item_fk";
            columns: ["item_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "items";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      item_tags: {
        Row: {
          created_at: string;
          item_id: string;
          tag_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          item_id: string;
          tag_id: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          item_id?: string;
          tag_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "item_tags_item_id_user_id_fkey";
            columns: ["item_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "items";
            referencedColumns: ["id", "user_id"];
          },
          {
            foreignKeyName: "item_tags_tag_id_user_id_fkey";
            columns: ["tag_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "tags";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      items: {
        Row: {
          archived_at: string | null;
          canonical_url: string | null;
          completed_on: string | null;
          created_at: string;
          deleted_at: string | null;
          description: string | null;
          enriched_at: string | null;
          enrichment_attempts: number;
          enrichment_error: string | null;
          enrichment_fingerprint: string | null;
          enrichment_started_at: string | null;
          enrichment_status: string;
          id: string;
          is_favorite: boolean;
          locked_fields: string[];
          metadata: NonNullable<Json>;
          notes: string | null;
          origin: string | null;
          original_url: string | null;
          platform: string | null;
          rating: number | null;
          review: string | null;
          search_fts: unknown;
          search_text: string | null;
          source: string | null;
          source_platform: string | null;
          status: string;
          thumbnail_url: string | null;
          title: string;
          title_sort: string | null;
          type: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          canonical_url?: string | null;
          completed_on?: string | null;
          created_at?: string;
          deleted_at?: string | null;
          description?: string | null;
          enriched_at?: string | null;
          enrichment_attempts?: number;
          enrichment_error?: string | null;
          enrichment_fingerprint?: string | null;
          enrichment_started_at?: string | null;
          enrichment_status?: string;
          id?: string;
          is_favorite?: boolean;
          locked_fields?: string[];
          metadata?: NonNullable<Json>;
          notes?: string | null;
          origin?: string | null;
          original_url?: string | null;
          platform?: never;
          rating?: number | null;
          review?: string | null;
          search_fts?: never;
          search_text?: never;
          source?: string | null;
          source_platform?: never;
          status?: string;
          thumbnail_url?: string | null;
          title: string;
          title_sort?: never;
          type: string;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          archived_at?: string | null;
          canonical_url?: string | null;
          completed_on?: string | null;
          created_at?: string;
          deleted_at?: string | null;
          description?: string | null;
          enriched_at?: string | null;
          enrichment_attempts?: number;
          enrichment_error?: string | null;
          enrichment_fingerprint?: string | null;
          enrichment_started_at?: string | null;
          enrichment_status?: string;
          id?: string;
          is_favorite?: boolean;
          locked_fields?: string[];
          metadata?: NonNullable<Json>;
          notes?: string | null;
          origin?: string | null;
          original_url?: string | null;
          platform?: never;
          rating?: number | null;
          review?: string | null;
          search_fts?: never;
          search_text?: never;
          source?: string | null;
          source_platform?: never;
          status?: string;
          thumbnail_url?: string | null;
          title?: string;
          title_sort?: never;
          type?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      map_entries: {
        Row: {
          created_at: string;
          group_id: string | null;
          id: string;
          map_id: string;
          note: string | null;
          position: number;
          publication_id: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          group_id?: string | null;
          id: string;
          map_id: string;
          note?: string | null;
          position: number;
          publication_id?: string | null;
          user_id: string;
        };
        Update: {
          created_at?: string;
          group_id?: string | null;
          id?: string;
          map_id?: string;
          note?: string | null;
          position?: number;
          publication_id?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "map_entries_group_in_map";
            columns: ["group_id", "map_id"];
            isOneToOne: false;
            referencedRelation: "map_groups";
            referencedColumns: ["id", "map_id"];
          },
          {
            foreignKeyName: "map_entries_group_in_map";
            columns: ["group_id", "map_id"];
            isOneToOne: false;
            referencedRelation: "public_map_groups";
            referencedColumns: ["id", "map_id"];
          },
          {
            foreignKeyName: "map_entries_map_id_user_id_fkey";
            columns: ["map_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "community_maps";
            referencedColumns: ["id", "user_id"];
          },
          {
            foreignKeyName: "map_entries_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "following_recommendations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "map_entries_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "own_map_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "map_entries_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "public_map_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "map_entries_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "public_places";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "map_entries_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "public_recommendations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "map_entries_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "publications";
            referencedColumns: ["id"];
          },
        ];
      };
      map_groups: {
        Row: {
          created_at: string;
          description: string | null;
          id: string;
          map_id: string;
          position: number;
          title: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          description?: string | null;
          id: string;
          map_id: string;
          position: number;
          title: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          id?: string;
          map_id?: string;
          position?: number;
          title?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "map_groups_map_id_user_id_fkey";
            columns: ["map_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "community_maps";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      moderation_actions: {
        Row: {
          action: string;
          administrator_id: string;
          administrator_username: string;
          created_at: string;
          id: number;
          new_state: string | null;
          note: string | null;
          previous_state: string | null;
          reason: string | null;
          report_id: string | null;
          target_id: string;
          target_label: string | null;
          target_owner_id: string | null;
          target_type: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          administrator_id: string;
          administrator_username: string;
          created_at?: string;
          id?: never;
          new_state?: string | null;
          note?: string | null;
          previous_state?: string | null;
          reason?: string | null;
          report_id?: string | null;
          target_id: string;
          target_label?: string | null;
          target_owner_id?: string | null;
          target_type: string;
        };
        Update: {
          action?: string;
          administrator_id?: string;
          administrator_username?: string;
          created_at?: string;
          id?: never;
          new_state?: string | null;
          note?: string | null;
          previous_state?: string | null;
          reason?: string | null;
          report_id?: string | null;
          target_id?: string;
          target_label?: string | null;
          target_owner_id?: string | null;
          target_type?: string;
        };
        Relationships: [];
      };
      moderation_restrictions: {
        Row: {
          appeal_message: string | null;
          appeal_status: string | null;
          appealed_at: string | null;
          board_position: number | null;
          created_at: string;
          label: string;
          level: string;
          message: string | null;
          owner_id: string;
          reason: string;
          target_id: string;
          target_type: string;
          was_published: boolean;
        };
        ComputedFields: never;
        Insert: {
          appeal_message?: string | null;
          appeal_status?: string | null;
          appealed_at?: string | null;
          board_position?: number | null;
          created_at?: string;
          label: string;
          level: string;
          message?: string | null;
          owner_id: string;
          reason: string;
          target_id: string;
          target_type: string;
          was_published?: boolean;
        };
        Update: {
          appeal_message?: string | null;
          appeal_status?: string | null;
          appealed_at?: string | null;
          board_position?: number | null;
          created_at?: string;
          label?: string;
          level?: string;
          message?: string | null;
          owner_id?: string;
          reason?: string;
          target_id?: string;
          target_type?: string;
          was_published?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "moderation_restrictions_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "moderation_restrictions_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "public_profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      notifications: {
        Row: {
          actor_id: string | null;
          comment_id: string | null;
          created_at: string;
          detail: Json | null;
          dismissed_at: string | null;
          id: string;
          kind: string;
          publication_id: string | null;
          read_at: string | null;
          recipient_id: string;
          withdrawn_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          comment_id?: string | null;
          created_at?: string;
          detail?: Json | null;
          dismissed_at?: string | null;
          id?: string;
          kind: string;
          publication_id?: string | null;
          read_at?: string | null;
          recipient_id: string;
          withdrawn_at?: string | null;
        };
        Update: {
          actor_id?: string | null;
          comment_id?: string | null;
          created_at?: string;
          detail?: Json | null;
          dismissed_at?: string | null;
          id?: string;
          kind?: string;
          publication_id?: string | null;
          read_at?: string | null;
          recipient_id?: string;
          withdrawn_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "notifications_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "public_profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_comment_id_fkey";
            columns: ["comment_id"];
            isOneToOne: false;
            referencedRelation: "public_comments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_comment_id_fkey";
            columns: ["comment_id"];
            isOneToOne: false;
            referencedRelation: "recommendation_comments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "following_recommendations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "own_map_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "public_map_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "public_places";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "public_recommendations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "publications";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_recipient_id_fkey";
            columns: ["recipient_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_recipient_id_fkey";
            columns: ["recipient_id"];
            isOneToOne: false;
            referencedRelation: "public_profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          avatar_path: string | null;
          bio: string | null;
          cover_path: string | null;
          created_at: string;
          display_name: string;
          id: string;
          interests: string[];
          location: string | null;
          onboarded_at: string | null;
          onboarding_step: number;
          social_links: string[];
          updated_at: string;
          username: string;
          website: string | null;
        };
        ComputedFields: never;
        Insert: {
          avatar_path?: string | null;
          bio?: string | null;
          cover_path?: string | null;
          created_at?: string;
          display_name: string;
          id: string;
          interests?: string[];
          location?: string | null;
          onboarded_at?: string | null;
          onboarding_step?: number;
          social_links?: string[];
          updated_at?: string;
          username: string;
          website?: string | null;
        };
        Update: {
          avatar_path?: string | null;
          bio?: string | null;
          cover_path?: string | null;
          created_at?: string;
          display_name?: string;
          id?: string;
          interests?: string[];
          location?: string | null;
          onboarded_at?: string | null;
          onboarding_step?: number;
          social_links?: string[];
          updated_at?: string;
          username?: string;
          website?: string | null;
        };
        Relationships: [];
      };
      publication_locations: {
        Row: {
          latitude: number;
          longitude: number;
          publication_id: string;
          shared_at: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          latitude: number;
          longitude: number;
          publication_id: string;
          shared_at?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          latitude?: number;
          longitude?: number;
          publication_id?: string;
          shared_at?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "publication_locations_publication_id_user_id_fkey";
            columns: ["publication_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "publications";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      publication_media: {
        Row: {
          byte_size: number;
          created_at: string;
          credit: string | null;
          credit_url: string | null;
          height: number | null;
          id: string;
          mime_type: string;
          publication_id: string;
          storage_path: string;
          user_id: string;
          width: number | null;
        };
        ComputedFields: never;
        Insert: {
          byte_size: number;
          created_at?: string;
          credit?: string | null;
          credit_url?: string | null;
          height?: number | null;
          id?: string;
          mime_type: string;
          publication_id: string;
          storage_path: string;
          user_id?: string;
          width?: number | null;
        };
        Update: {
          byte_size?: number;
          created_at?: string;
          credit?: string | null;
          credit_url?: string | null;
          height?: number | null;
          id?: string;
          mime_type?: string;
          publication_id?: string;
          storage_path?: string;
          user_id?: string;
          width?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "publication_media_publication_id_user_id_fkey";
            columns: ["publication_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "publications";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      publications: {
        Row: {
          caption: string | null;
          created_at: string;
          description: string | null;
          details: NonNullable<Json>;
          experience: string | null;
          featured_position: number | null;
          id: string;
          interests: string[];
          item_id: string | null;
          published_at: string | null;
          rating: number | null;
          search_text: string;
          shows_experience: boolean;
          shows_rating: boolean;
          source: string | null;
          source_url: string | null;
          status: string;
          title: string;
          topics: string[];
          type: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          caption?: string | null;
          created_at?: string;
          description?: string | null;
          details?: NonNullable<Json>;
          experience?: string | null;
          featured_position?: number | null;
          id?: string;
          interests?: never;
          item_id?: string | null;
          published_at?: string | null;
          rating?: number | null;
          search_text?: never;
          shows_experience?: boolean;
          shows_rating?: boolean;
          source?: string | null;
          source_url?: string | null;
          status?: string;
          title: string;
          topics?: never;
          type: string;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          caption?: string | null;
          created_at?: string;
          description?: string | null;
          details?: NonNullable<Json>;
          experience?: string | null;
          featured_position?: number | null;
          id?: string;
          interests?: never;
          item_id?: string | null;
          published_at?: string | null;
          rating?: number | null;
          search_text?: never;
          shows_experience?: boolean;
          shows_rating?: boolean;
          source?: string | null;
          source_url?: string | null;
          status?: string;
          title?: string;
          topics?: never;
          type?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "publications_item_owned";
            columns: ["item_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "items";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      recommendation_comments: {
        Row: {
          body: string;
          created_at: string;
          edited_at: string | null;
          id: string;
          publication_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          created_at?: string;
          edited_at?: string | null;
          id?: string;
          publication_id: string;
          user_id?: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          edited_at?: string | null;
          id?: string;
          publication_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "recommendation_comments_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "following_recommendations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recommendation_comments_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "own_map_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recommendation_comments_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "public_map_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recommendation_comments_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "public_places";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recommendation_comments_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "public_recommendations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recommendation_comments_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "publications";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recommendation_comments_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recommendation_comments_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "public_profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      recommendation_likes: {
        Row: {
          created_at: string;
          publication_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          publication_id: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          publication_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "recommendation_likes_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "following_recommendations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recommendation_likes_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "own_map_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recommendation_likes_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "public_map_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recommendation_likes_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "public_places";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recommendation_likes_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "public_recommendations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recommendation_likes_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "publications";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recommendation_likes_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recommendation_likes_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "public_profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      reports: {
        Row: {
          created_at: string;
          details: string | null;
          id: string;
          reason: string;
          reporter_id: string | null;
          snapshot: NonNullable<Json>;
          status: string;
          target_id: string;
          target_owner_id: string | null;
          target_type: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          details?: string | null;
          id?: string;
          reason: string;
          reporter_id?: string | null;
          snapshot: NonNullable<Json>;
          status?: string;
          target_id: string;
          target_owner_id?: string | null;
          target_type: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          details?: string | null;
          id?: string;
          reason?: string;
          reporter_id?: string | null;
          snapshot?: NonNullable<Json>;
          status?: string;
          target_id?: string;
          target_owner_id?: string | null;
          target_type?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reports_reporter_id_fkey";
            columns: ["reporter_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reports_reporter_id_fkey";
            columns: ["reporter_id"];
            isOneToOne: false;
            referencedRelation: "public_profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reports_target_owner_id_fkey";
            columns: ["target_owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reports_target_owner_id_fkey";
            columns: ["target_owner_id"];
            isOneToOne: false;
            referencedRelation: "public_profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      saved_maps: {
        Row: {
          created_at: string;
          map_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          map_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          map_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "saved_maps_map_id_fkey";
            columns: ["map_id"];
            isOneToOne: false;
            referencedRelation: "community_maps";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "saved_maps_map_id_fkey";
            columns: ["map_id"];
            isOneToOne: false;
            referencedRelation: "own_maps";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "saved_maps_map_id_fkey";
            columns: ["map_id"];
            isOneToOne: false;
            referencedRelation: "public_maps";
            referencedColumns: ["id"];
          },
        ];
      };
      tags: {
        Row: {
          created_at: string;
          id: string;
          name: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      user_blocks: {
        Row: {
          blocked_id: string;
          blocker_id: string;
          created_at: string;
        };
        ComputedFields: never;
        Insert: {
          blocked_id: string;
          blocker_id: string;
          created_at?: string;
        };
        Update: {
          blocked_id?: string;
          blocker_id?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_blocks_blocked_id_fkey";
            columns: ["blocked_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_blocks_blocked_id_fkey";
            columns: ["blocked_id"];
            isOneToOne: false;
            referencedRelation: "public_profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_blocks_blocker_id_fkey";
            columns: ["blocker_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_blocks_blocker_id_fkey";
            columns: ["blocker_id"];
            isOneToOne: false;
            referencedRelation: "public_profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      user_preferences: {
        Row: {
          notify_comments: boolean;
          notify_followers: boolean;
          notify_likes: boolean;
          suggest_profile: boolean;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          notify_comments?: boolean;
          notify_followers?: boolean;
          notify_likes?: boolean;
          suggest_profile?: boolean;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          notify_comments?: boolean;
          notify_followers?: boolean;
          notify_likes?: boolean;
          suggest_profile?: boolean;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_preferences_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_preferences_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "public_profiles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      collection_stats: {
        Row: {
          collection_id: string;
          item_count: number | null;
          post_count: number | null;
        };
        ComputedFields: never;
        Insert: {
          collection_id?: string | null;
          item_count?: never;
          post_count?: never;
        };
        Update: {
          collection_id?: string | null;
          item_count?: never;
          post_count?: never;
        };
        Relationships: [];
      };
      following_recommendations: {
        Row: {
          author_avatar_path: string | null;
          author_display_name: string;
          author_username: string;
          caption: string | null;
          comment_count: number | null;
          cover_credit: string | null;
          cover_credit_url: string | null;
          cover_height: number | null;
          cover_id: string | null;
          cover_width: number | null;
          description: string | null;
          details: NonNullable<Json>;
          experience: string | null;
          featured_position: number | null;
          followed_at: string;
          id: string;
          like_count: number | null;
          published_at: string | null;
          rating: number | null;
          source: string | null;
          source_url: string | null;
          title: string;
          type: string;
        };
        ComputedFields: never;
        Relationships: [];
      };
      guide_recommendations: {
        Row: {
          author_avatar_path: string | null;
          author_display_name: string | null;
          author_username: string | null;
          caption: string | null;
          comment_count: number | null;
          cover_credit: string | null;
          cover_credit_url: string | null;
          cover_height: number | null;
          cover_id: string | null;
          cover_width: number | null;
          description: string | null;
          details: Json | null;
          experience: string | null;
          featured_position: number | null;
          id: string | null;
          like_count: number | null;
          only_here: boolean | null;
          published_at: string | null;
          rating: number | null;
          source: string | null;
          source_url: string | null;
          title: string | null;
          type: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      library_type_counts: {
        Row: {
          active: number;
          archived: number;
          captured: number;
          current: number;
          favorites: number;
          finished: number;
          planned: number;
          recent: number;
          trashed: number;
          type: string;
        };
        ComputedFields: never;
        Relationships: [];
      };
      own_blocks: {
        Row: {
          avatar_path: string | null;
          created_at: string;
          display_name: string;
          username: string;
        };
        ComputedFields: never;
        Relationships: [];
      };
      own_guide_entries: {
        Row: {
          author_avatar_path: string | null;
          author_display_name: string | null;
          author_username: string | null;
          caption: string | null;
          comment_count: number | null;
          cover_credit: string | null;
          cover_credit_url: string | null;
          cover_height: number | null;
          cover_id: string | null;
          cover_width: number | null;
          description: string | null;
          details: Json | null;
          entry_id: string;
          experience: string | null;
          featured_position: number | null;
          guide_id: string;
          id: string | null;
          in_trash: boolean | null;
          like_count: number | null;
          note: string | null;
          only_here: boolean | null;
          own_item_id: string | null;
          own_status: string | null;
          own_title: string | null;
          own_type: string | null;
          position: number;
          publication_id: string | null;
          published_at: string | null;
          rating: number | null;
          section_id: string | null;
          source: string | null;
          source_url: string | null;
          title: string | null;
          type: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "guide_entries_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "following_recommendations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guide_entries_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "own_map_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guide_entries_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "public_map_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guide_entries_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "public_places";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guide_entries_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "public_recommendations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guide_entries_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "publications";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guide_entries_section_in_guide";
            columns: ["section_id", "guide_id"];
            isOneToOne: false;
            referencedRelation: "guide_sections";
            referencedColumns: ["id", "guide_id"];
          },
          {
            foreignKeyName: "guide_entries_section_in_guide";
            columns: ["section_id", "guide_id"];
            isOneToOne: false;
            referencedRelation: "public_guide_sections";
            referencedColumns: ["id", "guide_id"];
          },
        ];
      };
      own_guides: {
        Row: {
          cover_height: number | null;
          cover_media_id: string | null;
          cover_publication_id: string | null;
          cover_version: string | null;
          cover_width: number | null;
          created_at: string;
          description: string | null;
          entry_count: number;
          id: string;
          kind: string;
          own_count: number;
          preview_ids: string[] | null;
          published_at: string | null;
          revision: number;
          slug: string;
          title: string;
          total_count: number;
          undecided_count: number | null;
          updated_at: string;
          visibility: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "collections_cover_publication_id_fkey";
            columns: ["cover_publication_id"];
            isOneToOne: false;
            referencedRelation: "following_recommendations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "collections_cover_publication_id_fkey";
            columns: ["cover_publication_id"];
            isOneToOne: false;
            referencedRelation: "own_map_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "collections_cover_publication_id_fkey";
            columns: ["cover_publication_id"];
            isOneToOne: false;
            referencedRelation: "public_map_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "collections_cover_publication_id_fkey";
            columns: ["cover_publication_id"];
            isOneToOne: false;
            referencedRelation: "public_places";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "collections_cover_publication_id_fkey";
            columns: ["cover_publication_id"];
            isOneToOne: false;
            referencedRelation: "public_recommendations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "collections_cover_publication_id_fkey";
            columns: ["cover_publication_id"];
            isOneToOne: false;
            referencedRelation: "publications";
            referencedColumns: ["id"];
          },
        ];
      };
      own_map_entries: {
        Row: {
          author_avatar_path: string | null;
          author_display_name: string | null;
          author_username: string | null;
          caption: string | null;
          comment_count: number | null;
          cover_credit: string | null;
          cover_credit_url: string | null;
          cover_height: number | null;
          cover_id: string | null;
          cover_width: number | null;
          description: string | null;
          details: Json | null;
          entry_id: string;
          experience: string | null;
          featured_position: number | null;
          group_id: string | null;
          id: string | null;
          latitude: number | null;
          like_count: number | null;
          longitude: number | null;
          map_id: string;
          note: string | null;
          own_title: string | null;
          position: number;
          publication_id: string | null;
          published_at: string | null;
          rating: number | null;
          source: string | null;
          source_url: string | null;
          title: string | null;
          type: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "map_entries_group_in_map";
            columns: ["group_id", "map_id"];
            isOneToOne: false;
            referencedRelation: "map_groups";
            referencedColumns: ["id", "map_id"];
          },
          {
            foreignKeyName: "map_entries_group_in_map";
            columns: ["group_id", "map_id"];
            isOneToOne: false;
            referencedRelation: "public_map_groups";
            referencedColumns: ["id", "map_id"];
          },
          {
            foreignKeyName: "map_entries_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "following_recommendations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "map_entries_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "own_map_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "map_entries_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "public_map_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "map_entries_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "public_places";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "map_entries_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "public_recommendations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "map_entries_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "publications";
            referencedColumns: ["id"];
          },
        ];
      };
      own_maps: {
        Row: {
          category: string;
          cover_height: number | null;
          cover_media_id: string | null;
          cover_publication_id: string | null;
          cover_version: string | null;
          cover_width: number | null;
          created_at: string;
          description: string | null;
          destination: string | null;
          id: string;
          pinned_count: number;
          place_count: number;
          preview_ids: string[] | null;
          published_at: string | null;
          revision: number;
          slug: string;
          status: string;
          title: string;
          total_count: number;
          updated_at: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "community_maps_cover_publication_id_fkey";
            columns: ["cover_publication_id"];
            isOneToOne: false;
            referencedRelation: "following_recommendations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "community_maps_cover_publication_id_fkey";
            columns: ["cover_publication_id"];
            isOneToOne: false;
            referencedRelation: "own_map_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "community_maps_cover_publication_id_fkey";
            columns: ["cover_publication_id"];
            isOneToOne: false;
            referencedRelation: "public_map_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "community_maps_cover_publication_id_fkey";
            columns: ["cover_publication_id"];
            isOneToOne: false;
            referencedRelation: "public_places";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "community_maps_cover_publication_id_fkey";
            columns: ["cover_publication_id"];
            isOneToOne: false;
            referencedRelation: "public_recommendations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "community_maps_cover_publication_id_fkey";
            columns: ["cover_publication_id"];
            isOneToOne: false;
            referencedRelation: "publications";
            referencedColumns: ["id"];
          },
        ];
      };
      own_notifications: {
        Row: {
          actor_avatar_path: string | null;
          actor_display_name: string | null;
          actor_username: string | null;
          comment_excerpt: string | null;
          comment_id: string | null;
          created_at: string;
          detail: Json | null;
          id: string;
          kind: string;
          publication_id: string | null;
          publication_is_own: boolean | null;
          publication_title: string | null;
          read_at: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "notifications_comment_id_fkey";
            columns: ["comment_id"];
            isOneToOne: false;
            referencedRelation: "public_comments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_comment_id_fkey";
            columns: ["comment_id"];
            isOneToOne: false;
            referencedRelation: "recommendation_comments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "following_recommendations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "own_map_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "public_map_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "public_places";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "public_recommendations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notifications_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "publications";
            referencedColumns: ["id"];
          },
        ];
      };
      own_reports: {
        Row: {
          created_at: string;
          details: string | null;
          id: string;
          label: string | null;
          reason: string;
          status: string | null;
          target_type: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string | null;
          details?: string | null;
          id?: string | null;
          label?: never;
          reason?: string | null;
          status?: never;
          target_type?: string | null;
        };
        Update: {
          created_at?: string | null;
          details?: string | null;
          id?: string | null;
          label?: never;
          reason?: string | null;
          status?: never;
          target_type?: string | null;
        };
        Relationships: [];
      };
      own_restrictions: {
        Row: {
          appeal_message: string | null;
          appeal_status: string | null;
          appealed_at: string | null;
          created_at: string;
          label: string;
          level: string;
          message: string | null;
          reason: string;
          target_id: string;
          target_type: string;
        };
        ComputedFields: never;
        Insert: {
          appeal_message?: string | null;
          appeal_status?: string | null;
          appealed_at?: string | null;
          created_at?: string | null;
          label?: string | null;
          level?: string | null;
          message?: string | null;
          reason?: string | null;
          target_id?: string | null;
          target_type?: string | null;
        };
        Update: {
          appeal_message?: string | null;
          appeal_status?: string | null;
          appealed_at?: string | null;
          created_at?: string | null;
          label?: string | null;
          level?: string | null;
          message?: string | null;
          reason?: string | null;
          target_id?: string | null;
          target_type?: string | null;
        };
        Relationships: [];
      };
      public_comments: {
        Row: {
          author_avatar_path: string | null;
          author_display_name: string;
          author_username: string;
          body: string;
          created_at: string;
          edited_at: string | null;
          id: string;
          publication_id: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "recommendation_comments_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "following_recommendations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recommendation_comments_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "own_map_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recommendation_comments_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "public_map_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recommendation_comments_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "public_places";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recommendation_comments_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "public_recommendations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recommendation_comments_publication_id_fkey";
            columns: ["publication_id"];
            isOneToOne: false;
            referencedRelation: "publications";
            referencedColumns: ["id"];
          },
        ];
      };
      public_guide_entries: {
        Row: {
          author_avatar_path: string | null;
          author_display_name: string | null;
          author_username: string | null;
          caption: string | null;
          comment_count: number | null;
          cover_credit: string | null;
          cover_credit_url: string | null;
          cover_height: number | null;
          cover_id: string | null;
          cover_width: number | null;
          description: string | null;
          details: Json | null;
          entry_id: string;
          experience: string | null;
          featured_position: number | null;
          guide_id: string;
          id: string | null;
          like_count: number | null;
          note: string | null;
          only_here: boolean | null;
          position: number;
          published_at: string | null;
          rating: number | null;
          section_id: string | null;
          source: string | null;
          source_url: string | null;
          title: string | null;
          type: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "guide_entries_section_in_guide";
            columns: ["section_id", "guide_id"];
            isOneToOne: false;
            referencedRelation: "guide_sections";
            referencedColumns: ["id", "guide_id"];
          },
          {
            foreignKeyName: "guide_entries_section_in_guide";
            columns: ["section_id", "guide_id"];
            isOneToOne: false;
            referencedRelation: "public_guide_sections";
            referencedColumns: ["id", "guide_id"];
          },
        ];
      };
      public_guide_sections: {
        Row: {
          description: string | null;
          guide_id: string;
          id: string;
          position: number;
          title: string;
        };
        ComputedFields: never;
        Relationships: [];
      };
      public_guides: {
        Row: {
          author_avatar_path: string | null;
          author_display_name: string;
          author_username: string;
          cover_height: number | null;
          cover_media_id: string | null;
          cover_version: string | null;
          cover_width: number | null;
          description: string | null;
          entry_count: number;
          id: string;
          like_count: number;
          preview_ids: string[] | null;
          published_at: string | null;
          slug: string;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Relationships: [];
      };
      public_map_entries: {
        Row: {
          author_avatar_path: string | null;
          author_display_name: string;
          author_username: string;
          caption: string | null;
          comment_count: number | null;
          cover_credit: string | null;
          cover_credit_url: string | null;
          cover_height: number | null;
          cover_id: string | null;
          cover_width: number | null;
          description: string | null;
          details: NonNullable<Json>;
          entry_id: string;
          experience: string | null;
          featured_position: number | null;
          group_id: string | null;
          id: string;
          latitude: number | null;
          like_count: number | null;
          longitude: number | null;
          map_id: string;
          note: string | null;
          position: number;
          published_at: string | null;
          rating: number | null;
          source: string | null;
          source_url: string | null;
          title: string;
          type: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "map_entries_group_in_map";
            columns: ["group_id", "map_id"];
            isOneToOne: false;
            referencedRelation: "map_groups";
            referencedColumns: ["id", "map_id"];
          },
          {
            foreignKeyName: "map_entries_group_in_map";
            columns: ["group_id", "map_id"];
            isOneToOne: false;
            referencedRelation: "public_map_groups";
            referencedColumns: ["id", "map_id"];
          },
        ];
      };
      public_map_groups: {
        Row: {
          description: string | null;
          id: string;
          map_id: string;
          position: number;
          title: string;
        };
        ComputedFields: never;
        Relationships: [];
      };
      public_maps: {
        Row: {
          author_avatar_path: string | null;
          author_display_name: string;
          author_username: string;
          category: string;
          cover_height: number | null;
          cover_media_id: string | null;
          cover_version: string | null;
          cover_width: number | null;
          description: string | null;
          destination: string | null;
          id: string;
          pinned_count: number;
          place_count: number;
          preview_ids: string[] | null;
          published_at: string | null;
          save_count: number | null;
          slug: string;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Relationships: [];
      };
      public_places: {
        Row: {
          author_avatar_path: string | null;
          author_display_name: string;
          author_username: string;
          caption: string | null;
          comment_count: number | null;
          cover_credit: string | null;
          cover_credit_url: string | null;
          cover_height: number | null;
          cover_id: string | null;
          cover_width: number | null;
          description: string | null;
          details: NonNullable<Json>;
          experience: string | null;
          featured_position: number | null;
          id: string;
          latitude: number | null;
          like_count: number | null;
          longitude: number | null;
          published_at: string | null;
          rating: number | null;
          source: string | null;
          source_url: string | null;
          title: string;
          type: string;
        };
        ComputedFields: never;
        Relationships: [];
      };
      public_profiles: {
        Row: {
          avatar_path: string | null;
          bio: string | null;
          cover_path: string | null;
          created_at: string;
          display_name: string;
          followers_count: number | null;
          following_count: number | null;
          id: string;
          interests: string[];
          location: string | null;
          onboarded_at: string | null;
          recommendations_count: number | null;
          social_links: string[];
          username: string;
          website: string | null;
        };
        ComputedFields: never;
        Insert: {
          avatar_path?: string | null;
          bio?: string | null;
          cover_path?: string | null;
          created_at?: string | null;
          display_name?: string | null;
          followers_count?: never;
          following_count?: never;
          id?: string | null;
          interests?: string[] | null;
          location?: string | null;
          onboarded_at?: string | null;
          recommendations_count?: never;
          social_links?: string[] | null;
          username?: string | null;
          website?: string | null;
        };
        Update: {
          avatar_path?: string | null;
          bio?: string | null;
          cover_path?: string | null;
          created_at?: string | null;
          display_name?: string | null;
          followers_count?: never;
          following_count?: never;
          id?: string | null;
          interests?: string[] | null;
          location?: string | null;
          onboarded_at?: string | null;
          recommendations_count?: never;
          social_links?: string[] | null;
          username?: string | null;
          website?: string | null;
        };
        Relationships: [];
      };
      public_recommendation_types: {
        Row: {
          author_username: string;
          total: number;
          type: string;
        };
        ComputedFields: never;
        Relationships: [];
      };
      public_recommendations: {
        Row: {
          author_avatar_path: string | null;
          author_display_name: string;
          author_username: string;
          caption: string | null;
          comment_count: number | null;
          cover_credit: string | null;
          cover_credit_url: string | null;
          cover_height: number | null;
          cover_id: string | null;
          cover_width: number | null;
          description: string | null;
          details: NonNullable<Json>;
          experience: string | null;
          featured_position: number | null;
          id: string;
          like_count: number | null;
          published_at: string | null;
          rating: number | null;
          source: string | null;
          source_url: string | null;
          title: string;
          type: string;
        };
        ComputedFields: never;
        Relationships: [];
      };
      tag_counts: {
        Row: {
          created_at: string;
          id: string;
          item_count: number;
          name: string;
        };
        ComputedFields: never;
        Relationships: [];
      };
    };
    Functions: {
      are_http_urls: { Args: { value: string[] }; Returns: boolean };
      can_follow: { Args: { target: string }; Returns: boolean };
      can_interact: { Args: { p_publication: string }; Returns: boolean };
      collection_rules_valid: { Args: { rules: Json }; Returns: boolean };
      decline_review: {
        Args: { p_id: string; p_note?: string; p_type: string };
        Returns: undefined;
      };
      discover_facets: {
        Args: {
          p_covers?: boolean;
          p_interest?: string;
          p_query?: string;
          p_topic_limit?: number;
          p_topics?: string[];
          p_types?: string[];
        };
        Returns: {
          cover_id: string;
          facet: string;
          key: string;
          kind: string;
          label: string;
          total: number;
        }[];
      };
      discover_guides: {
        Args: {
          p_as_of?: string;
          p_interest?: string;
          p_limit?: number;
          p_offset?: number;
          p_query?: string;
          p_sort?: string;
          p_topics?: string[];
          p_types?: string[];
        };
        Returns: {
          author_avatar_path: string | null;
          author_display_name: string;
          author_username: string;
          cover_height: number | null;
          cover_media_id: string | null;
          cover_version: string | null;
          cover_width: number | null;
          description: string | null;
          entry_count: number;
          id: string;
          like_count: number;
          preview_ids: string[] | null;
          published_at: string | null;
          slug: string;
          title: string;
          updated_at: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "public_guides";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      discover_map_facets: {
        Args: { p_category?: string; p_destination?: string; p_limit?: number };
        Returns: {
          facet: string;
          key: string;
          label: string;
          total: number;
        }[];
      };
      discover_maps: {
        Args: {
          p_as_of?: string;
          p_category?: string;
          p_destination?: string;
          p_following?: boolean;
          p_limit?: number;
          p_offset?: number;
          p_sort?: string;
        };
        Returns: {
          author_avatar_path: string | null;
          author_display_name: string;
          author_username: string;
          category: string;
          cover_height: number | null;
          cover_media_id: string | null;
          cover_version: string | null;
          cover_width: number | null;
          description: string | null;
          destination: string | null;
          id: string;
          pinned_count: number;
          place_count: number;
          preview_ids: string[] | null;
          published_at: string | null;
          save_count: number | null;
          slug: string;
          title: string;
          updated_at: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "public_maps";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      discover_profiles: {
        Args: {
          p_interest?: string;
          p_limit?: number;
          p_offset?: number;
          p_query?: string;
          p_sort?: string;
        };
        Returns: {
          avatar_path: string;
          bio: string;
          display_name: string;
          followers_count: number;
          follows_you: boolean;
          id: string;
          interests: string[];
          is_following: boolean;
          location: string;
          onboarded_at: string;
          preview_ids: string[];
          recommendations_count: number;
          shared_interests: string[];
          username: string;
        }[];
      };
      discover_recommendations: {
        Args: {
          p_as_of?: string;
          p_interest?: string;
          p_limit?: number;
          p_offset?: number;
          p_query?: string;
          p_sort?: string;
          p_topics?: string[];
          p_types?: string[];
        };
        Returns: {
          author_avatar_path: string | null;
          author_display_name: string;
          author_username: string;
          caption: string | null;
          comment_count: number | null;
          cover_credit: string | null;
          cover_credit_url: string | null;
          cover_height: number | null;
          cover_id: string | null;
          cover_width: number | null;
          description: string | null;
          details: NonNullable<Json>;
          experience: string | null;
          featured_position: number | null;
          id: string;
          like_count: number | null;
          published_at: string | null;
          rating: number | null;
          source: string | null;
          source_url: string | null;
          title: string;
          type: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "public_recommendations";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      discoverable_publications: {
        Args: {
          p_as_of: string;
          p_interest: string;
          p_patterns: string[];
          p_topics: string[];
          p_types: string[];
        };
        Returns: {
          caption: string | null;
          created_at: string;
          description: string | null;
          details: NonNullable<Json>;
          experience: string | null;
          featured_position: number | null;
          id: string;
          interests: string[];
          item_id: string | null;
          published_at: string | null;
          rating: number | null;
          search_text: string;
          shows_experience: boolean;
          shows_rating: boolean;
          source: string | null;
          source_url: string | null;
          status: string;
          title: string;
          topics: string[];
          type: string;
          updated_at: string;
          user_id: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "publications";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      dismiss_notifications: { Args: { p_ids?: string[]; p_until?: string }; Returns: number };
      escape_like: { Args: { value: string }; Returns: string };
      explore_sections: {
        Args: { p_limit?: number };
        Returns: {
          author_username: string;
          followed: boolean;
          id: string;
          place: number;
          section: string;
          title_key: string;
          type: string;
        }[];
      };
      feature_recommendation: { Args: { p_featured: boolean; p_id: string }; Returns: undefined };
      following_posts: {
        Args: { p_before_at?: string; p_before_id?: string; p_limit?: number; p_since?: string };
        Returns: {
          author_avatar_path: string | null;
          author_display_name: string;
          author_username: string;
          caption: string | null;
          comment_count: number | null;
          cover_credit: string | null;
          cover_credit_url: string | null;
          cover_height: number | null;
          cover_id: string | null;
          cover_width: number | null;
          description: string | null;
          details: NonNullable<Json>;
          experience: string | null;
          featured_position: number | null;
          id: string;
          like_count: number | null;
          published_at: string | null;
          rating: number | null;
          source: string | null;
          source_url: string | null;
          title: string;
          type: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "public_recommendations";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      guide_cover_file: {
        Args: { p_guide_id: string };
        Returns: {
          is_public: boolean;
          mime_type: string;
          storage_path: string;
        }[];
      };
      guide_cover_is_public: { Args: { object_name: string }; Returns: boolean };
      guide_slug_base: { Args: { title: string }; Returns: string };
      guide_text: { Args: { value: string }; Returns: string };
      is_administrator: { Args: Record<PropertyKey, never>; Returns: boolean };
      is_calendar_date: { Args: { value: string }; Returns: boolean };
      is_http_url: { Args: { value: string }; Returns: boolean };
      is_item_url: { Args: { value: string }; Returns: boolean };
      is_reserved_username: { Args: { name: string }; Returns: boolean };
      item_progress_valid: { Args: { progress: Json }; Returns: boolean };
      item_search_text: {
        Args: {
          description: string;
          metadata: Json;
          notes: string;
          source: string;
          title: string;
          url: string;
        };
        Returns: string;
      };
      map_cover_file: {
        Args: { p_map_id: string };
        Returns: {
          is_public: boolean;
          mime_type: string;
          storage_path: string;
        }[];
      };
      map_cover_is_public: { Args: { object_name: string }; Returns: boolean };
      map_destination_keys: { Args: { p_destination: string }; Returns: string[] };
      mark_notifications_read: { Args: { p_ids?: string[]; p_until?: string }; Returns: number };
      moderate_report: {
        Args: { p_id: string; p_note?: string; p_status?: string };
        Returns: undefined;
      };
      moderate_target: {
        Args: {
          p_from: string;
          p_id: string;
          p_level: string;
          p_message?: string;
          p_note?: string;
          p_reason: string;
          p_report?: string;
          p_type: string;
        };
        Returns: string;
      };
      moderation_counts: {
        Args: Record<PropertyKey, never>;
        Returns: {
          open_reports: number;
          reviews: number;
        }[];
      };
      moderation_history: {
        Args: { p_before?: number; p_limit?: number };
        Returns: {
          action: string;
          administrator_id: string;
          administrator_username: string;
          created_at: string;
          id: number;
          new_state: string | null;
          note: string | null;
          previous_state: string | null;
          reason: string | null;
          report_id: string | null;
          target_id: string;
          target_label: string | null;
          target_owner_id: string | null;
          target_type: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "moderation_actions";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      moderation_queue: {
        Args: {
          p_limit?: number;
          p_offset?: number;
          p_reason?: string;
          p_sort?: string;
          p_status?: string;
          p_type?: string;
        };
        Returns: {
          author_username: string;
          created_at: string;
          details: string;
          id: string;
          label: string;
          open_reports: number;
          priority: number;
          reason: string;
          restriction: string;
          status: string;
          target_id: string;
          target_type: string;
        }[];
      };
      moderation_report: { Args: { p_id: string }; Returns: Json };
      moderation_reviews: {
        Args: { p_limit?: number; p_offset?: number };
        Returns: {
          appeal_message: string;
          appealed_at: string;
          content: Json;
          created_at: string;
          label: string;
          level: string;
          message: string;
          owner_username: string;
          reason: string;
          target_id: string;
          target_type: string;
        }[];
      };
      newest_of_each: {
        Args: { p_each?: number; p_types: string[] };
        Returns: {
          archived_at: string | null;
          canonical_url: string | null;
          completed_on: string | null;
          created_at: string;
          deleted_at: string | null;
          description: string | null;
          enriched_at: string | null;
          enrichment_attempts: number;
          enrichment_error: string | null;
          enrichment_fingerprint: string | null;
          enrichment_started_at: string | null;
          enrichment_status: string;
          id: string;
          is_favorite: boolean;
          locked_fields: string[];
          metadata: NonNullable<Json>;
          notes: string | null;
          origin: string | null;
          original_url: string | null;
          platform: string | null;
          rating: number | null;
          review: string | null;
          search_fts: unknown;
          search_text: string | null;
          source: string | null;
          source_platform: string | null;
          status: string;
          thumbnail_url: string | null;
          title: string;
          title_sort: string | null;
          type: string;
          updated_at: string;
          user_id: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "items";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      own_copies: {
        Args: { p_ids: string[] };
        Returns: {
          item_id: string;
          item_rating: number;
          item_status: string;
          item_type: string;
          publication_id: string;
        }[];
      };
      posts_about: {
        Args: {
          p_details?: Json;
          p_except?: string;
          p_limit?: number;
          p_title: string;
          p_type: string;
          p_url?: string;
        };
        Returns: {
          author_avatar_path: string | null;
          author_display_name: string;
          author_username: string;
          caption: string | null;
          comment_count: number | null;
          cover_credit: string | null;
          cover_credit_url: string | null;
          cover_height: number | null;
          cover_id: string | null;
          cover_width: number | null;
          description: string | null;
          details: NonNullable<Json>;
          experience: string | null;
          featured_position: number | null;
          id: string;
          like_count: number | null;
          published_at: string | null;
          rating: number | null;
          source: string | null;
          source_url: string | null;
          title: string;
          type: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "public_recommendations";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      profile_connections: {
        Args: {
          p_direction: string;
          p_limit?: number;
          p_offset?: number;
          p_query?: string;
          p_username: string;
        };
        Returns: {
          avatar_path: string;
          bio: string;
          display_name: string;
          followed_at: string;
          followers_count: number;
          follows_you: boolean;
          id: string;
          interests: string[];
          is_following: boolean;
          recommendations_count: number;
          username: string;
        }[];
      };
      publication_detail_keys: { Args: { content_type: string }; Returns: string[] };
      publication_details_valid: {
        Args: { content_type: string; details: Json };
        Returns: boolean;
      };
      publication_media_file: {
        Args: { p_media_id: string };
        Returns: {
          is_public: boolean;
          mime_type: string;
          storage_path: string;
        }[];
      };
      publication_media_is_public: { Args: { object_name: string }; Returns: boolean };
      rank_recommendations: {
        Args: {
          p_as_of: string;
          p_interest: string;
          p_limit: number;
          p_offset: number;
          p_query: string;
          p_sort: string;
          p_topics: string[];
          p_types: string[];
        };
        Returns: {
          ranked_id: string;
          ranked_place: number;
        }[];
      };
      recommendation_interests: { Args: { p_details: Json; p_type: string }; Returns: string[] };
      recommendation_search_text: {
        Args: { p_caption: string; p_description: string; p_details: Json; p_title: string };
        Returns: string;
      };
      recommendation_topic_list: {
        Args: { p_details: Json };
        Returns: {
          key: string;
          kind: string;
          label: string;
        }[];
      };
      recommendation_topics: { Args: { p_details: Json }; Returns: string[] };
      related_to_recommendation: {
        Args: { p_id: string };
        Returns: {
          id: string;
          place: number;
          relation: string;
        }[];
      };
      reorder_collection: {
        Args: { p_collection_id: string; p_item_ids: string[] };
        Returns: number;
      };
      request_review: {
        Args: { p_id: string; p_message: string; p_type: string };
        Returns: undefined;
      };
      save_guide: {
        Args: {
          p_description: string;
          p_entries: Json;
          p_guide_id: string;
          p_revision: number;
          p_sections: Json;
          p_title: string;
        };
        Returns: number;
      };
      save_map: {
        Args: {
          p_category: string;
          p_description: string;
          p_destination: string;
          p_entries: Json;
          p_groups: Json;
          p_map_id: string;
          p_revision: number;
          p_title: string;
        };
        Returns: number;
      };
      search_fold: { Args: { p_value: string }; Returns: string };
      search_library: {
        Args: {
          p_collection_id?: string;
          p_facets?: Json;
          p_favorite?: boolean;
          p_home_platforms?: string[];
          p_limit?: number;
          p_min_rating?: number;
          p_offset?: number;
          p_platforms?: string[];
          p_saved_after?: string;
          p_saved_before?: string;
          p_scope?: string;
          p_sort?: string;
          p_state?: string;
          p_statuses?: string[];
          p_tag_ids?: string[];
          p_terms?: string[];
          p_types?: string[];
        };
        Returns: {
          id: string;
          total: number;
        }[];
      };
      search_patterns: { Args: { p_query: string }; Returns: string[] };
      search_places: {
        Args: { p_limit?: number; p_mine?: boolean; p_offset?: number; p_query?: string };
        Returns: {
          author_avatar_path: string | null;
          author_display_name: string;
          author_username: string;
          caption: string | null;
          comment_count: number | null;
          cover_credit: string | null;
          cover_credit_url: string | null;
          cover_height: number | null;
          cover_id: string | null;
          cover_width: number | null;
          description: string | null;
          details: NonNullable<Json>;
          experience: string | null;
          featured_position: number | null;
          id: string;
          latitude: number | null;
          like_count: number | null;
          longitude: number | null;
          published_at: string | null;
          rating: number | null;
          source: string | null;
          source_url: string | null;
          title: string;
          type: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "public_places";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      search_recommendations: {
        Args: { p_limit?: number; p_mine?: boolean; p_offset?: number; p_query?: string };
        Returns: {
          author_avatar_path: string | null;
          author_display_name: string;
          author_username: string;
          caption: string | null;
          comment_count: number | null;
          cover_credit: string | null;
          cover_credit_url: string | null;
          cover_height: number | null;
          cover_id: string | null;
          cover_width: number | null;
          description: string | null;
          details: NonNullable<Json>;
          experience: string | null;
          featured_position: number | null;
          id: string;
          like_count: number | null;
          published_at: string | null;
          rating: number | null;
          source: string | null;
          source_url: string | null;
          title: string;
          type: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "public_recommendations";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      set_map_saved: { Args: { p_map_id: string; p_saved: boolean }; Returns: boolean };
      set_taste_board: { Args: { p_ids: string[] }; Returns: undefined };
      set_user_blocked: { Args: { p_blocked: boolean; p_username: string }; Returns: boolean };
      share_place_location: {
        Args: { p_latitude: number; p_longitude: number; p_publication_id: string };
        Returns: undefined;
      };
      show_in_collection: {
        Args: { p_collection_id: string; p_item_ids: string[]; p_keep_ids?: string[] };
        Returns: number;
      };
      submit_report: {
        Args: { p_details?: string; p_id: string; p_reason: string; p_type: string };
        Returns: string;
      };
      topic_key: { Args: { p_value: string }; Returns: string };
      unread_notifications: { Args: Record<PropertyKey, never>; Returns: number };
      url_host: { Args: { url: string }; Returns: string };
      username_available: { Args: { name: string }; Returns: boolean };
      whats_current: {
        Args: Record<PropertyKey, never>;
        Returns: {
          library: string;
          unread: number;
        }[];
      };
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
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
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
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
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
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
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
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const;
