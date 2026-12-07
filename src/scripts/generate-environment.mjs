import fs from 'node:fs';
import path from 'node:path';

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
        'SUPABASE_URL e SUPABASE_ANON_KEY precisam estar configuradas.'
    );
}

const environment = {
    production: true,
    supabaseUrl,
    supabaseAnonKey,
};

const content = `
export const environment = ${JSON.stringify(environment, null, 2)};
`;

const directory = path.resolve('src/environments');

fs.mkdirSync(directory, { recursive: true });

fs.writeFileSync(
    path.join(directory, 'environment.ts'),
    content
);

fs.writeFileSync(
    path.join(directory, 'environment.prod.ts'),
    content
);

console.log('Environment gerado com sucesso!');