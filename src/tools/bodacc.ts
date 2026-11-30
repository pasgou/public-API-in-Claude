/**
 * BODACC — annonces commerciales (DILA), jeu « annonces-commerciales » sur www.bodacc.fr (Opendatasoft, Explore API v2.1).
 * Doc : https://www.bodacc.fr/api/explore/v2.1/swagger.json ; fiche API DILA (27/03/2026) :
 * https://echanges.dila.gouv.fr/OPENDATA/BODACC/DILA_API-BODACC_Presentation_20260327.pdf
 * Accès libre et gratuit, Licence Ouverte 2.0 ; mention de paternité « bodacc.fr/DILA ».
 * Données personnelles (commerçants personnes physiques) : réutilisation soumise à la loi Informatique et libertés
 * (CRPA art. L322-2, avertissement DILA). Les annonces civiles (rétablissements personnels, successions) ne sont pas dans l'API.
 * Limites Opendatasoft : 100 résultats par appel, offset + limit < 10 000.
 */
import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { json, prune, readOnly } from "../format.js";
import { request } from "../http.js";

const BASE = "https://www.bodacc.fr/api/explore/v2.1/catalog/datasets/annonces-commerciales/records";
const SERVICE = "BODACC (bodacc.fr)";
const SOURCE = "BODACC, bodacc.fr/DILA, Licence Ouverte 2.0";
/** Champs publiés sous forme de chaîne JSON par l'API : décodés pour être lisibles. */
const JSON_FIELDS = [
  "listepersonnes", "listeetablissements", "jugement", "acte", "modificationsgenerales", "radiationaurcs", "depot",
  "listeprecedentexploitant", "listeprecedentproprietaire", "divers", "parutionavisprecedent",
];
/** Champs techniques ou redondants (libellés conservés, codes région et sous-dossier PDF retirés). */
const DROP = new Set(["parution", "pdf_parution_subfolder", "ispdf_unitaire", "region_code", "region_nom_officiel", "typeavis", "familleavis"]);

const FAMILLES = {
  creation: "Créations",
  immatriculation: "Immatriculations",
  modification: "Modifications diverses",
  radiation: "Radiations",
  vente: "Ventes et cessions",
  collective: "Procédures collectives",
  conciliation: "Procédures de conciliation",
  retablissement_professionnel: "Rétablissements professionnels",
  dpc: "Dépôts des comptes",
  divers: "Avis divers",
} as const;

const quote = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format AAAA-MM-JJ");

function decode(r: Record<string, unknown>): unknown {
  const out: Record<string, unknown> = { ...r };
  for (const f of JSON_FIELDS) {
    const v = out[f];
    if (typeof v === "string") {
      try {
        out[f] = JSON.parse(v);
      } catch {
        /* valeur laissée telle quelle */
      }
    }
  }
  // registre : ["123456789", "123 456 789"] → SIREN sans espaces, dédoublonnés.
  if (Array.isArray(out.registre)) out.siren = [...new Set(out.registre.map((x) => String(x).replace(/\s/g, "")))];
  delete out.registre;
  return prune(out, DROP);
}

export function registerBodacc(server: McpServer) {
  server.registerTool(
    "bodacc_rechercher",
    {
      title: "BODACC : annonces commerciales",
      description:
        "Annonces du Bulletin officiel des annonces civiles et commerciales (DILA), depuis 2008 : créations, immatriculations, modifications, radiations, " +
        "ventes et cessions de fonds, procédures collectives (sauvegarde, redressement, liquidation), conciliations, dépôts des comptes. " +
        "Filtrer par SIREN pour l'historique d'une entreprise, ou par famille, département et période pour une veille. Résultats du plus récent au plus ancien, " +
        "avec le texte structuré de l'annonce (jugement, acte, dépôt…) et son lien bodacc.fr. Citer la date de parution, le bulletin (A, B, C) et le n° d'annonce. " +
        "Sans clé. Les rétablissements personnels et successions ne sont pas diffusés par l'API. Données personnelles : ne pas les réutiliser hors du besoin de l'utilisateur.",
      inputSchema: z.strictObject({
        siren: z.string().regex(/^\d{3}\s?\d{3}\s?\d{3}$/, "SIREN à 9 chiffres").optional().describe("SIREN de l'entreprise (9 chiffres)"),
        texte: z.string().min(2).optional().describe("Recherche plein texte (dénomination, ville, nature du jugement…)"),
        famille: z.enum(Object.keys(FAMILLES) as [keyof typeof FAMILLES, ...Array<keyof typeof FAMILLES>]).optional().describe(
          Object.entries(FAMILLES).map(([k, v]) => `${k} = ${v}`).join(" ; "),
        ),
        bulletin: z.enum(["A", "B", "C"]).optional().describe("A : ventes, créations, immatriculations, procédures collectives, avis divers ; B : modifications et radiations ; C : dépôts des comptes"),
        type_avis: z.enum(["annonce", "rectificatif", "annulation"]).optional(),
        departement: z.string().regex(/^(\d{2,3}|2[AB])$/).optional().describe("Code département, ex. '75', '2A', '974'"),
        date_min: date.optional().describe("Parution à partir du (AAAA-MM-JJ)"),
        date_max: date.optional().describe("Parution jusqu'au (AAAA-MM-JJ)"),
        id: z.string().optional().describe("Identifiant d'annonce, ex. 'A202611300001' (lecture d'une annonce)"),
        par_page: z.number().int().min(1).max(50).default(10),
        decalage: z.number().int().min(0).max(9_950).default(0),
      }),
      annotations: readOnly,
    },
    async (a, ctx) => {
      const where: string[] = [];
      if (a.id) where.push(`id=${quote(a.id)}`);
      if (a.siren) where.push(`registre=${quote(a.siren.replace(/\s/g, ""))}`);
      if (a.texte) where.push(`search(${quote(a.texte)})`);
      if (a.famille) where.push(`familleavis=${quote(a.famille)}`);
      if (a.bulletin) where.push(`publicationavis=${quote(a.bulletin)}`);
      if (a.type_avis) where.push(`typeavis=${quote(a.type_avis)}`);
      if (a.departement) where.push(`numerodepartement=${quote(a.departement)}`);
      if (a.date_min) where.push(`dateparution>=date'${a.date_min}'`);
      if (a.date_max) where.push(`dateparution<=date'${a.date_max}'`);
      if (!where.length) throw new Error("Préciser au moins un critère : siren, texte, famille, departement, période ou id.");
      const d = await request<{ total_count: number; results: Array<Record<string, unknown>> }>(BASE, {
        service: SERVICE,
        query: { where: where.join(" AND "), order_by: "dateparution desc, numeroannonce desc", limit: a.par_page, offset: a.decalage },
        signal: ctx.mcpReq.signal,
      });
      const fin = a.decalage + d.results.length;
      return json(
        prune({
          source: SOURCE,
          total: d.total_count,
          resultats: d.results.map(decode),
          suite: fin < d.total_count ? (fin + a.par_page <= 10_000 ? `Rappeler avec decalage=${fin}` : "Limite de 10 000 résultats atteinte : restreindre la période.") : undefined,
        }),
      );
    },
  );
}
