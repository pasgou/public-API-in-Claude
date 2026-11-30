/**
 * INSEE — API « Séries chronologiques » (Banque de données macro-économiques, BDM), SDMX 2.1.
 * Doc : fiche data.gouv.fr « API Séries chronologiques » (https://www.data.gouv.fr/dataservices/api-series-chronologiques) ;
 * spécification OpenAPI et CGU sur le portail INSEE (api-apimanager.insee.fr, API BDM).
 * Accès libre sans clé ; 30 interrogations par minute (CGU du 14/05/2020). Réponses en SDMX-ML (XML) uniquement.
 * Citation exigée par les CGU : « Insee, BDM/{regroupement}, date de l'extraction ».
 * Identifiants (idbank) du catalogue : vérifiés dans les réponses de l'API le 30/11/2026 (attribut TITLE_FR).
 */
import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { json, readOnly } from "../format.js";
import { ApiError, request } from "../http.js";

const BASE = "https://api.insee.fr/series/BDM/V1/data/SERIES_BDM";
const SERVICE = "INSEE (séries chronologiques BDM)";

const CATALOGUE = {
  ILC: { idbank: "001532540", regroupement: "ILC-ILAT-ICC" },
  ILC_VARIATION_ANNUELLE: { idbank: "001532541", regroupement: "ILC-ILAT-ICC" },
  ILAT: { idbank: "001617112", regroupement: "ILC-ILAT-ICC" },
  ILAT_VARIATION_ANNUELLE: { idbank: "001617113", regroupement: "ILC-ILAT-ICC" },
  ICC: { idbank: "000008630", regroupement: "ILC-ILAT-ICC" },
  ICC_MOYENNE_4_TRIMESTRES: { idbank: "000604030", regroupement: "ILC-ILAT-ICC" },
  IRL: { idbank: "001515333", regroupement: "IRL" },
  IRL_CORSE: { idbank: "010760507", regroupement: "IRL" },
  IRL_OUTRE_MER: { idbank: "010760509", regroupement: "IRL" },
  IPC: { idbank: "011814630", regroupement: "IPC-2025" },
  IPC_HORS_TABAC: { idbank: "011814056", regroupement: "IPC-2025" },
  SMIC_HORAIRE_BRUT: { idbank: "000822484", regroupement: "SMIC-COTISATIONS" },
  SMIC_MENSUEL_BRUT: { idbank: "000879877", regroupement: "SMIC-COTISATIONS" },
} as const;
type Code = keyof typeof CATALOGUE;
const CODES = Object.keys(CATALOGUE) as [Code, ...Code[]];

const QUALITE: Record<string, string> = { DEF: "définitive", P: "provisoire", SD: "semi-définitive", E: "estimée" };
const periode = z.string().regex(/^\d{4}(-(Q[1-4]|S[12]|\d{2}))?$/, "AAAA, AAAA-Qn (trimestre), AAAA-Sn ou AAAA-MM");

const attrs = (s: string) => Object.fromEntries([...s.matchAll(/([\w:]+)="([^"]*)"/g)].map((m) => [m[1], m[2].replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&")]));

/** Extrait les séries et observations d'une réponse SDMX-ML 2.1 « StructureSpecificData ». */
function parse(xml: string) {
  const erreur = xml.match(/<(?:mes|message):ErrorMessage[^>]*code="(\d+)"[^>]*>([\s\S]*?)<\/(?:mes|message):ErrorMessage>/);
  if (erreur) {
    const textes = [...erreur[2].matchAll(/<com(?:mon)?:Text[^>]*>([\s\S]*?)<\/com(?:mon)?:Text>/g)].map((m) => m[1]).join(" ");
    throw new Error(`${SERVICE} : erreur ${erreur[1]}. ${textes}`);
  }
  return [...xml.matchAll(/<Series\s([^>]*?)(?:\/>|>([\s\S]*?)<\/Series>)/g)].map((m) => {
    const a = attrs(m[1]);
    const obs = [...(m[2] ?? "").matchAll(/<Obs\s([^>]*?)\/>/g)].map((o) => {
      const b = attrs(o[1]);
      return {
        periode: b.TIME_PERIOD,
        valeur: b.OBS_VALUE === undefined || b.OBS_VALUE === "" ? null : Number(b.OBS_VALUE),
        ...(b.OBS_QUAL && b.OBS_QUAL !== "DEF" ? { qualite: QUALITE[b.OBS_QUAL] ?? b.OBS_QUAL } : {}),
        ...(b.DATE_JO ? { date_jo: b.DATE_JO } : {}),
      };
    });
    return {
      idbank: a.IDBANK,
      titre: a.TITLE_FR,
      frequence: { A: "annuelle", T: "trimestrielle", M: "mensuelle", S: "semestrielle" }[a.FREQ] ?? a.FREQ,
      unite: a.UNIT_MEASURE === "SO" ? "indice" : a.UNIT_MEASURE === "POURCENT" ? "%" : a.UNIT_MEASURE === "EUROS" ? "€" : a.UNIT_MEASURE,
      ...(a.BASIND && a.BASIND !== "SO" ? { base: a.BASIND } : {}),
      ...(a.SERIE_ARRETEE === "TRUE" ? { serie_arretee: true } : {}),
      derniere_mise_a_jour: a.LAST_UPDATE,
      observations: obs,
    };
  });
}

export function registerInsee(server: McpServer) {
  server.registerTool(
    "insee_indice",
    {
      title: "INSEE : indices et séries (loyers, construction, prix, SMIC)",
      description:
        "Valeurs officielles des séries chronologiques de l'INSEE (BDM) : ILC, ILAT, IRL (métropole, Corse, outre-mer), ICC et moyenne sur 4 trimestres, " +
        "indice des prix à la consommation (ensemble, hors tabac), SMIC horaire et mensuel brut ; ou toute série par son identifiant idbank (9 chiffres). " +
        "Renvoie pour chaque période la valeur, sa date de parution au Journal officiel quand elle existe, et signale les valeurs provisoires. " +
        "Utile pour l'indexation d'un bail (ILC, ILAT, IRL) ou d'un contrat. Citer « Insee, BDM/<regroupement>, extraction du <date> » avec la période et la date JO. " +
        "Par défaut les 4 dernières valeurs ; sinon periode_debut / periode_fin (ex. 2025-Q1, 2026-11). Sans clé.",
      inputSchema: z.strictObject({
        indices: z.array(z.enum(CODES)).min(1).max(13).optional().describe("Séries du catalogue"),
        idbanks: z.array(z.string().regex(/^\d{9}$/)).min(1).max(20).optional().describe("Autres séries par idbank (insee.fr, rubrique Indices et séries chronologiques)"),
        periode_debut: periode.optional(),
        periode_fin: periode.optional(),
        dernieres: z.number().int().min(1).max(120).optional().describe("Nombre de dernières valeurs (défaut 4 sans période)"),
      }),
      annotations: readOnly,
    },
    async (a, ctx) => {
      const ids = [...new Set([...(a.indices ?? []).map((c) => CATALOGUE[c].idbank), ...(a.idbanks ?? [])])];
      if (!ids.length) throw new Error(`Préciser indices (${CODES.join(", ")}) ou idbanks.`);
      const xml = await request<string>(`${BASE}/${ids.join("+")}`, {
        service: SERVICE,
        headers: { Accept: "application/xml" },
        raw: true,
        query: {
          startPeriod: a.periode_debut,
          endPeriod: a.periode_fin,
          lastNObservations: a.dernieres ?? (a.periode_debut || a.periode_fin ? undefined : 4),
        },
        signal: ctx.mcpReq.signal,
      }).catch((e: unknown) => {
        // L'API répond 404 (erreur SDMX 100) quand aucune série ne correspond ou qu'aucune valeur n'existe sur la période.
        if (e instanceof ApiError && e.status === 404) {
          throw new Error(`${SERVICE} : aucune valeur pour ${ids.join(", ")} sur la période demandée. Vérifier les idbanks (9 chiffres) et la période.`);
        }
        throw e;
      });
      const extraction = new Date().toISOString().slice(0, 10);
      const parId = new Map<string, { code: string; regroupement: string }>(Object.entries(CATALOGUE).map(([code, v]) => [v.idbank, { code, regroupement: v.regroupement }]));
      const series = parse(xml).map((s) => {
        const c = parId.get(s.idbank);
        return {
          ...(c ? { indice: c.code } : {}),
          ...s,
          citation: `Insee, BDM/${c?.regroupement ?? `série ${s.idbank}`}, extraction du ${extraction.split("-").reverse().join("/")}`,
        };
      });
      const manquants = ids.filter((id) => !series.some((s) => s.idbank === id));
      return json({
        source: "INSEE, Banque de données macro-économiques (API Séries chronologiques)",
        series,
        ...(manquants.length ? { introuvables: manquants } : {}),
        ...(series.length ? {} : { message: "Aucune valeur pour ces séries et cette période." }),
      });
    },
  );
}
