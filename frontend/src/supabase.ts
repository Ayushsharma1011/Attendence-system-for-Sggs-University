import { getApiBaseUrl } from "./api";

export type PublicConfig = {
  supabase: {
    supabaseUrl: string | null;
    supabaseAnonKey: string | null;
    configured: boolean;
  };
};

export async function getPublicConfig(): Promise<PublicConfig> {
  const response = await fetch(`${getApiBaseUrl()}/config/public`);
  if (!response.ok) throw new Error("Unable to load public config");
  return response.json();
}
