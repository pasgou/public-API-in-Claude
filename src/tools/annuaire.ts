/**
 * Annuaire de l'administration et des services publics (DILA, service-public.gouv.fr) — Opendatasoft, Explore API v2.1.
 * Jeux : « api-lannuaire-administration-locale-competence-geographique » (commune → identifiants des services compétents)
 *        « api-lannuaire-administration » (coordonnées, horaires, site, téléphone).
 * Doc : fiches data.gouv.fr « API Annuaire de l'administration… » et documentation technique DILA (06/12/2023) :
 * https://api-lannuaire.service-public.gouv.fr/api/datasets/1.0/api-lannuaire-administration/attachments/documentation_technique_api_annuaire_de_l_administration_pdf/
 * Accès libre, Licence Ouverte 2.0. Mise à jour quotidienne (jours ouvrés). /records : 100 résultats au plus.
 */
import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { json, prune, readOnly } from "../format.js";
import { request } from "../http.js";

const BASE = "https://api-lannuaire.service-public.gouv.fr/api/explore/v2.1/catalog/datasets";
const SERVICE = "Annuaire de l'administration (service-public.gouv.fr)";
const SOURCE = "Annuaire de l'administration, service-public.gouv.fr (DILA), Licence Ouverte 2.0";
const MAX_PAR_TYPE = 10;

/** Types de services utiles aux entreprises (codes de la DILA, liste complète via le jeu de compétence géographique). */
const TYPES_ENTREPRISE: Record<string, string> = {
  sie: "Service des impôts des entreprises",
  sip: "Service des impôts des particuliers",
  centre_impots_fonciers: "Centre des impôts fonciers",
  urssaf: "Urssaf",
  msa: "MSA",
  tribunal_commerce: "Tribunal de commerce (greffe)",
  tae: "Tribunal des activités économiques (greffe)",
  tgi: "Tribunal judiciaire",
  prudhommes: "Conseil de prud'hommes",
  cci: "Chambre de commerce et d'industrie",
  chambre_metier: "Chambre de métiers et de l'artisanat",
  ddets: "Direction départementale de l'emploi, du travail et des solidarités",
  inpi: "INPI",
  mairie: "Mairie",
};
const DEFAUT = ["sie", "urssaf", "tribunal_commerce", "tae", "tgi", "prudhommes", "cci", "chambre_metier"];

const quote = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
const parse = (v: unknown) => {
  if (typeof v !== "string") return v;
  try {
    return JSON.parse(v);
  } catch {
    return v;
  }
};
const valeurs = (v: unknown) => (Array.isArray(v) ? v.map((x: { valeur?: string }) => x?.valeur).filter(Boolean) : undefined);

function service(r: Record<string, unknown>) {
  const adresses = parse(r.adresse) as Array<Record<string, string>> | undefined;
  const a = Array.isArray(adresses) ? adresses.find((x) => x.type_adresse === "Adresse") ?? adresses[0] : undefined;
  const horaires = parse(r.plage_ouverture) as Array<Record<string, string>> | undefined;
  return prune({
    nom: r.nom,
    adresse: a ? [a.complement1, a.complement2, a.numero_voie, a.service_distribution, `${a.code_postal ?? ""} ${a.nom_commune ?? ""}`.trim()].filter(Boolean).join(", ") : undefined,
    telephone: valeurs(parse(r.telephone)),
    courriel: r.adresse_courriel,
    site: valeurs(parse(r.site_internet)),
    formulaire_contact: r.formulaire_contact,
    horaires: Array.isArray(horaires)
      ? horaires.map((h) =>
          [h.nom_jour_debut === h.nom_jour_fin ? h.nom_jour_debut : `${h.nom_jour_debut}–${h.nom_jour_fin}`,
            [h.valeur_heure_debut_1, h.valeur_heure_fin_1].filter(Boolean).map((x) => x.slice(0, 5)).join("–"),
            [h.valeur_heure_debut_2, h.valeur_heure_fin_2].filter(Boolean).map((x) => x.slice(0, 5)).join("–"), h.commentaire]
            .filter(Boolean).join(" "),
        )
      : undefined,
    information: r.information_complementaire,
    siret: r.siret,
    fiche: r.url_service_public,
  });
}

export function registerAnnuaire(server: McpServer) {
  server.registerTool(
    "administration_competente",
    {
      title: "Administrations compétentes pour une commune",
      description:
        "Services publics compétents pour une commune, avec coordonnées, horaires et lien service-public.gouv.fr (Annuaire de l'administration, DILA) : " +
        "par défaut SIE, Urssaf, greffe du tribunal de commerce ou des activités économiques, tribunal judiciaire, prud'hommes, CCI, chambre de métiers. " +
        "Fournir le code commune INSEE (obtenu avec adresse_geocoder, champ citycode ; arrondissement pour Paris, Lyon, Marseille) ou une adresse. " +
        "Dans les grandes villes, l'annuaire peut renvoyer plusieurs services d'un même type (ex. plusieurs SIE) : le rattachement exact d'une entreprise " +
        "dépend de son adresse et se confirme dans son espace professionnel impots.gouv.fr. Sans clé.",
      inputSchema: z.strictObject({
        code_insee: z.string().regex(/^[0-9][0-9AB][0-9]{3}$/).optional().describe("Code commune INSEE, ex. '69381'"),
        adresse: z.string().min(5).max(200).optional().describe("Adresse, si le code commune n'est pas connu (géocodée via la Géoplateforme)"),
        types: z
          .array(z.string().regex(/^[a-z_]+$/))
          .min(1)
          .max(15)
          .optional()
          .describe(`Codes de type de service (défaut : ${DEFAUT.join(", ")}). Autres : ${Object.keys(TYPES_ENTREPRISE).filter((t) => !DEFAUT.includes(t)).join(", ")}…`),
      }),
      annotations: readOnly,
    },
    async (a, ctx) => {
      let code = a.code_insee;
      let adresseGeocodee: string | undefined;
      if (!code) {
        if (!a.adresse) throw new Error("Fournir code_insee ou adresse.");
        const g = await request<{ features?: Array<{ properties?: Record<string, string> }> }>("https://data.geopf.fr/geocodage/search", {
          service: "Géoplateforme (géocodage IGN)",
          query: { q: a.adresse, index: "address", limit: 1, autocomplete: "0" },
          signal: ctx.mcpReq.signal,
        });
        const p = g.features?.[0]?.properties;
        if (!p?.citycode) throw new Error("Adresse introuvable : préciser le code postal et la commune, ou utiliser adresse_geocoder.");
        code = p.citycode;
        adresseGeocodee = p.label;
      }
      const types = a.types ?? DEFAUT;
      const comp = await request<{ results: Array<{ code_type_service_local: string; nom_commune?: string; id_service_local: string }> }>(
        `${BASE}/api-lannuaire-administration-locale-competence-geographique/records`,
        {
          service: SERVICE,
          query: {
            select: "code_type_service_local,nom_commune,id_service_local",
            where: `code_insee_commune=${quote(code)} AND code_type_service_local IN (${types.map(quote).join(",")})`,
            limit: 100,
          },
          signal: ctx.mcpReq.signal,
        },
      );
      if (!comp.results.length) {
        return json({ source: SOURCE, code_insee: code, services: [], message: "Aucun service de ces types pour ce code commune. Vérifier le code (arrondissement pour Paris, Lyon, Marseille) ou les types demandés." });
      }
      const parType = new Map<string, string[]>();
      for (const r of comp.results) {
        const ids = parse(r.id_service_local);
        parType.set(r.code_type_service_local, [...(parType.get(r.code_type_service_local) ?? []), ...(Array.isArray(ids) ? ids.map(String) : [String(ids)])]);
      }
      const voulus = [...parType.values()].flatMap((ids) => ids.slice(0, MAX_PAR_TYPE));
      const det = await request<{ results: Array<Record<string, unknown>> }>(`${BASE}/api-lannuaire-administration/records`, {
        service: SERVICE,
        query: { where: voulus.map((id) => `id=${quote(id)}`).join(" OR "), limit: 100 },
        signal: ctx.mcpReq.signal,
      });
      const parId = new Map(det.results.map((r) => [String(r.id), r]));
      const services = [...parType.entries()].map(([type, ids]) => ({
        type,
        libelle: TYPES_ENTREPRISE[type],
        services: ids.slice(0, MAX_PAR_TYPE).map((id) => parId.get(id)).filter((r): r is Record<string, unknown> => !!r).map(service),
        ...(ids.length > MAX_PAR_TYPE ? { autres: ids.length - MAX_PAR_TYPE } : {}),
        ...(ids.length > 1 ? { note: "Plusieurs services de ce type : choisir selon l'adresse exacte ou la spécialité." } : {}),
      }));
      return json(prune({ source: SOURCE, code_insee: code, commune: comp.results[0]?.nom_commune, adresse_geocodee: adresseGeocodee, services }));
    },
  );
}
