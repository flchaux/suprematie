// Imports de fichiers par URL (Vite : `import url from "./fichier.mp3?url"`).
declare module "*?url" {
  const url: string;
  export default url;
}

// Feuilles de style importées pour leur effet (Vite les injecte dans la page).
declare module "*.css";

// Vite : `import.meta.glob("motif", { eager: true, query: "?url", import: "default" })` (textures, sols, modèles Sculta).
interface ImportMeta {
  glob(pattern: string, options?: { eager?: boolean; query?: string; import?: string }): Record<string, unknown>;
}
