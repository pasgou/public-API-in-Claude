/**
 * BOAMP — Bulletin officiel des annonces des marchés publics (DILA), jeu « boamp » (Opendatasoft, Explore API v2.1).
 * Doc : fiche data.gouv.fr « API Bulletin officiel des annonces des marchés publics (BOAMP) », spécification
 * https://boamp-datadila.opendatasoft.com/api/v2/swagger.json, modèle https://boamp-datadila.opendatasoft.com/explore/dataset/boamp/information/
 * Accès libre et gratuit, Licence Ouverte 2.0 ; avertissement DILA sur les données personnelles.
 */
import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { json, prune, readOnly } from "../format.js";
import { request } from "../http.js";

const BASE = "https://boamp-datadila.opendatasoft.com/api/explore/v2.1/catalog/datasets/boamp/records";
const SERVICE = "BOAMP (boamp.fr)";
const SOURCE = "BOAMP, boamp.fr (DILA), Licence Ouverte 2.0";
const CHAMPS =
  "idweb,objet,nature_categorise_libelle,famille_libelle,type_marche,procedure_libelle,nomacheteur,titulaire,code_departement," +
  "dateparution,datelimitereponse,descripteur_libelle,criteres,etat,url_avis,annonce_lie";
const quote = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format AAAA-MM-JJ");

export function registerBoamp(server: McpServer) {
  server.registerTool(
    "boamp_rechercher",
    {
      title: "BOAMP : marchés publics",
      description:
        "Annonces du Bulletin officiel des annonces des marchés publics (DILA) : avis de marché (appels d'offres, avec date limite de réponse) et résultats " +
        "(attributaires). Filtres : mots-clés, acheteur, titulaire, département, type de marché, période, appels encore ouverts. Du plus récent au plus ancien, " +
        "avec le lien boamp.fr. Citer le n° d'avis (idweb) et la date de parution. Sans clé.",
      inputSchema: z.strictObject({
        texte: z.string().min(2).optional().describe("Mots-clés (objet, descripteurs…), ex. 'expertise comptable'"),
        nature: z.enum(["avis", "resultat"]).optional().describe("avis = appel à la concurrence ; resultat = attribution"),
        ouverts: z.boolean().default(false).describe("true = seulement les avis dont la date limite de réponse n'est pas passée"),
        acheteur: z.string().min(2).optional().describe("Nom (ou partie) de l'acheteur public"),
        titulaire: z.string().min(2).optional().describe("Nom (ou partie) de l'entreprise attributaire"),
        departement: z.string().regex(/^(\d{1,3}|2[AB])$/).optional().describe("Département, ex. '69', '01', '2A'"),
        type_marche: z.enum(["SERVICES", "TRAVAUX", "FOURNITURES"]).optional(),
        date_min: date.optional().describe("Parution à partir du (AAAA-MM-JJ)"),
        date_max: date.optional(),
        par_page: z.number().int().min(1).max(50).default(10),
        decalage: z.number().int().min(0).max(9_950).default(0),
      }),
      annotations: readOnly,
    },
    async (a, ctx) => {
      const where: string[] = [];
      if (a.texte) where.push(`search(${quote(a.texte)})`);
      if (a.nature) where.push(`startswith(nature_categorise, ${quote(a.nature === "avis" ? "appeloffre" : "attribution")})`);
      if (a.ouverts) where.push("datelimitereponse >= now()");
      if (a.acheteur) where.push(`nomacheteur LIKE ${quote(a.acheteur)}`);
      if (a.titulaire) where.push(`titulaire LIKE ${quote(a.titulaire)}`);
      // L'API code les départements sans zéro initial (« 1 » pour l'Ain).
      if (a.departement) where.push(`code_departement=${quote(a.departement.replace(/^0+(?=\d)/, ""))}`);
      if (a.type_marche) where.push(`type_marche=${quote(a.type_marche)}`);
      if (a.date_min) where.push(`dateparution>=date'${a.date_min}'`);
      if (a.date_max) where.push(`dateparution<=date'${a.date_max}'`);
      if (!where.length) throw new Error("Préciser au moins un critère (texte, acheteur, titulaire, département, période…).");
      const d = await request<{ total_count: number; results: Array<Record<string, unknown>> }>(BASE, {
        service: SERVICE,
        query: { select: CHAMPS, where: where.join(" AND "), order_by: "dateparution desc", limit: a.par_page, offset: a.decalage },
        signal: ctx.mcpReq.signal,
      });
      const resultats = d.results.map((r) => {
        const nature = typeof r.nature_categorise_libelle === "string" ? r.nature_categorise_libelle.replace(/\/$/, "") : r.nature_categorise_libelle;
        return prune({ ...r, nature_categorise_libelle: undefined, nature });
      });
      const fin = a.decalage + resultats.length;
      return json(
        prune({
          source: SOURCE,
          total: d.total_count,
          resultats,
          suite: fin < d.total_count ? (fin + a.par_page <= 10_000 ? `Rappeler avec decalage=${fin}` : "Limite de 10 000 résultats : restreindre la recherche.") : undefined,
        }) ?? { source: SOURCE, total: 0, resultats: [] },
      );
    },
  );
}
