import { mkdirSync, writeFileSync } from 'node:fs';

const supabaseUrl = process.env.SUPABASE_URL;

const supabaseKey =
    process.env.SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY;

if (!supabaseUrl || !supabaseKey) {
    throw new Error(
        'Variáveis SUPABASE_URL e SUPABASE_ANON_KEY (ou SUPABASE_PUBLISHABLE_KEY) não configuradas.'
    );
}

const environmentDirectory = 'src/environments';

mkdirSync(environmentDirectory, { recursive: true });

const environmentContent = (production) => `
export const environment = {
  production: ${production},
  supabaseUrl: '${supabaseUrl}',
  supabaseKey: '${supabaseKey}',
};
`;

writeFileSync(
    `${environmentDirectory}/environment.ts`,
    environmentContent(false)
);

writeFileSync(
    `${environmentDirectory}/environment.prod.ts`,
    environmentContent(true)
);

console.log('Arquivos de environment gerados com sucesso!');