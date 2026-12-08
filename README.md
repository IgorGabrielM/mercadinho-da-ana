## 🗄️ Modelagem do Banco de Dados

O banco de dados utiliza PostgreSQL através do Supabase, com controle de acesso por meio de Row Level Security (RLS).

### Diagrama de entidades e relacionamentos

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : possui

    CATEGORIES ||--o{ PRODUCTS : classifica

    AUTH_USERS {
        uuid id PK
        string phone
    }

    PROFILES {
        uuid id PK, FK
        string full_name
        string phone
        user_role role
        boolean is_active
        timestamp created_at
        timestamp updated_at
    }

    CATEGORIES {
        uuid id PK
        string name
        boolean is_active
        timestamp created_at
        timestamp updated_at
    }

    PRODUCTS {
        uuid id PK
        uuid category_id FK
        string name
        string description
        decimal price
        string image_url
        integer stock_quantity
        boolean is_active
        timestamp created_at
        timestamp updated_at
    }
```

### 📋 Descrição das entidades

| Entidade | Responsabilidade |
|---|---|
| `auth.users` | Gerenciamento de autenticação pelo Supabase Auth. |
| `profiles` | Informações dos usuários e controle de permissões. |
| `categories` | Cadastro e gerenciamento de categorias. |
| `products` | Catálogo de produtos, preços, imagens e estoque atual. |

### 🔐 Controle de permissões

A aplicação trabalha inicialmente com dois perfis:

- **ADMIN:** acesso administrativo, gerenciamento de produtos, categorias e usuários.
- **EMPLOYEE:** acesso ao catálogo e às próprias informações.

As permissões são aplicadas diretamente no banco de dados através de políticas RLS, garantindo que as restrições não dependam exclusivamente da interface Angular.

### 📦 Controle de estoque

O estoque é controlado diretamente pelo campo `stock_quantity` da tabela `products`.

- Estoque inicial igual a zero.
- Produtos sem estoque não poderão ser vendidos.
- Administradores poderão atualizar as quantidades.
- O sistema deverá alertar quando o estoque atingir 5 unidades ou menos.


### 🛠️ Tecnologias

- Angular
- TypeScript
- Supabase
- PostgreSQL
- Supabase Auth
- Row Level Security (RLS)
  - Supabase Edge Functions
