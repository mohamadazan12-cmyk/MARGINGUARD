# MarginGuard — Entity Relationship Diagram (ERD)

Seluruh kepemilikan data mengikuti rantai tegas:
`auth.users → profiles / businesses → business records`

Relasi lintas tabel menggunakan **Composite Foreign Key** `(owner_user_id, business_id)` dan `(business_id, <entity_id>)` sehingga PostgreSQL menolak secara fisik segala percobaan penautan bahan, produk, resep, transaksi, atau percakapan AI lintas akun.

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : "1:1 id"
    AUTH_USERS ||--o| BUSINESSES : "1:1 owner_user_id (Phase 3)"
    AUTH_USERS ||--o{ PRIVACY_CONSENTS : "user_id"
    AUTH_USERS ||--o{ MIGRATION_RECORDS : "user_id"
    AUTH_USERS ||--o{ AI_DAILY_USAGE : "user_id"
    AUTH_USERS ||--o{ AI_REQUEST_RESERVATIONS : "user_id"

    BUSINESSES ||--|| BUSINESS_SETTINGS : "owner_user_id + business_id"
    BUSINESSES ||--o{ INGREDIENTS : "owner_user_id + business_id"
    BUSINESSES ||--o{ INGREDIENT_PURCHASES : "owner_user_id + business_id"
    BUSINESSES ||--o{ INGREDIENT_PRICE_HISTORY : "owner_user_id + business_id"
    BUSINESSES ||--o{ PRODUCTS : "owner_user_id + business_id"
    BUSINESSES ||--o{ RECIPES : "owner_user_id + business_id"
    BUSINESSES ||--o{ RECIPE_ITEMS : "owner_user_id + business_id"
    BUSINESSES ||--o{ SALES : "owner_user_id + business_id"
    BUSINESSES ||--o{ OPERATING_EXPENSES : "owner_user_id + business_id"
    BUSINESSES ||--o{ CAPITAL_TRANSACTIONS : "owner_user_id + business_id"
    BUSINESSES ||--o{ RISK_ALERTS : "owner_user_id + business_id"
    BUSINESSES ||--o{ SAVED_SCENARIOS : "owner_user_id + business_id"
    BUSINESSES ||--o{ AI_CONVERSATIONS : "owner_user_id + business_id"

    INGREDIENTS ||--o{ INGREDIENT_PURCHASES : "business_id + ingredient_id (RESTRICT)"
    INGREDIENTS ||--o{ INGREDIENT_PRICE_HISTORY : "business_id + ingredient_id (RESTRICT)"
    INGREDIENT_PURCHASES ||--o| INGREDIENT_PRICE_HISTORY : "business_id + purchase_id (SET NULL)"
    INGREDIENTS ||--o{ RECIPE_ITEMS : "business_id + ingredient_id (RESTRICT)"
    INGREDIENTS ||--o{ RISK_ALERTS : "business_id + ingredient_id (CASCADE)"

    PRODUCTS ||--o{ RECIPES : "business_id + product_id (CASCADE)"
    RECIPES ||--o{ RECIPE_ITEMS : "business_id + recipe_id (CASCADE)"
    PRODUCTS ||--o{ SALES : "business_id + product_id (RESTRICT)"
    PRODUCTS ||--o{ SAVED_SCENARIOS : "business_id + product_id (RESTRICT)"

    AI_CONVERSATIONS ||--o{ AI_MESSAGES : "business_id + conversation_id (CASCADE)"

    PROFILES {
        uuid id PK
        varchar full_name
        varchar email
        timestamptz created_at
        timestamptz updated_at
    }

    BUSINESSES {
        uuid id PK
        uuid owner_user_id UK
        varchar name
        varchar business_type
        varchar location_text
        text reference_region_key
        text timezone
    }

    BUSINESS_SETTINGS {
        uuid business_id PK
        uuid owner_user_id
        numeric target_margin_pct
        numeric price_alert_threshold_pct
        integer manual_price_stale_days
    }

    INGREDIENTS {
        uuid id PK
        uuid business_id
        uuid owner_user_id
        varchar name
        text base_unit
        text mapping_type
        varchar commodity_id
        timestamptz archived_at
    }

    INGREDIENT_PURCHASES {
        uuid id PK
        uuid business_id
        uuid ingredient_id
        date purchase_date
        numeric quantity
        text unit
        numeric total_rp
        text payment_method
        varchar idempotency_key
    }

    INGREDIENT_PRICE_HISTORY {
        uuid id PK
        uuid business_id
        uuid ingredient_id
        uuid purchase_id
        text kind
        numeric unit_price_per_base_rp
        date actual_date
    }

    PRODUCTS {
        uuid id PK
        uuid business_id
        varchar name
        numeric selling_price_rp
        text pricing_mode
        integer batch_yield
        integer recipe_version
        timestamptz archived_at
    }

    RECIPES {
        uuid id PK
        uuid business_id
        uuid product_id
        integer version
        boolean is_active
    }

    RECIPE_ITEMS {
        uuid id PK
        uuid recipe_id
        uuid product_id
        uuid ingredient_id
        numeric quantity
        text unit
    }

    SALES {
        uuid id PK
        uuid business_id
        uuid product_id
        date sale_date
        integer quantity
        numeric sell_price_rp_snapshot
        numeric hpp_rp_snapshot
        text payment_method
        jsonb edit_history
    }

    OPERATING_EXPENSES {
        uuid id PK
        uuid business_id
        date expense_date
        text expense_type
        varchar category
        numeric amount_rp
    }

    CAPITAL_TRANSACTIONS {
        uuid id PK
        uuid business_id
        date transaction_date
        text direction
        numeric amount_rp
        text reason
    }

    RISK_ALERTS {
        uuid id PK
        uuid business_id
        uuid ingredient_id
        varchar dedup_key
        text alert_type
        text severity
        text status
    }

    SAVED_SCENARIOS {
        uuid id PK
        uuid business_id
        uuid product_id
        varchar title
        text objective
        jsonb baseline_snapshot
        jsonb results
    }

    AI_CONVERSATIONS {
        uuid id PK
        uuid business_id
        varchar title
        timestamptz updated_at
    }

    AI_MESSAGES {
        uuid id PK
        uuid conversation_id
        varchar pair_id
        text role
        text content
        jsonb response_payload
    }

    PRIVACY_CONSENTS {
        uuid id PK
        uuid user_id
        text consent_type
        varchar policy_version
        boolean granted
        timestamptz granted_at
        timestamptz revoked_at
    }

    AI_DAILY_USAGE {
        uuid user_id PK
        date day_key PK
        integer used_count
        integer daily_limit
    }
```

## Jaminan Integritas Lintas Akun

1. **Resep lintas akun ditolak DB:** `recipe_items` memakai `FOREIGN KEY (business_id, ingredient_id) REFERENCES ingredients(business_id, id)`.
2. **Pembelian lintas akun ditolak DB:** `ingredient_purchases` memakai `FOREIGN KEY (business_id, ingredient_id) REFERENCES ingredients(business_id, id)`.
3. **Penjualan & simulasi lintas akun ditolak DB:** `sales` dan `saved_scenarios` memakai `FOREIGN KEY (business_id, product_id) REFERENCES products(business_id, id)`.
4. **Pesan AI lintas akun ditolak DB:** `ai_messages` memakai `FOREIGN KEY (business_id, conversation_id) REFERENCES ai_conversations(business_id, id)`.
5. **Riwayat tidak pernah rusak oleh hard delete:** Relasi historis memakai `ON DELETE RESTRICT`; aplikasi mengarsipkan (`archived_at`) bahan atau produk yang sudah dipakai di resep atau transaksi.
