/**
 * Géoplateforme (IGN) — géocodage et autocomplétion, données BAN, BD TOPO® (lieux) et Parcellaire Express (parcelles).
 * Doc : https://cartes.gouv.fr/aide/fr/guides-utilisateur/utiliser-les-services-de-la-geoplateforme/geocodage/
 *       https://cartes.gouv.fr/aide/fr/guides-utilisateur/utiliser-les-services-de-la-geoplateforme/autocompletion/
 * OpenAPI : https://data.geopf.fr/geocodage/openapi.yaml et https://data.geopf.fr/geocodage/completion/openapi.yaml
 * Accès libre sans clé ; limites par IP : géocodage 50 req/s, autocomplétion 10 req/s (HTTP 429 + Retry-After 5 s).
 */
import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { json, prune, readOnly } from "../format.js";
import { request } from "../http.js";

const GEOCODAGE = "https://data.geopf.fr/geocodage";
const SERVICE = "Géoplateforme (géocodage IGN)";
const SOURCES = {
  address: "Géoplateforme IGN, Base Adresse Nationale (BAN)",
  poi: "Géoplateforme IGN, BD TOPO® (points d'intérêt)",
  parcel: "Géoplateforme IGN, Parcellaire Express (PCI)",
} as const;
const SOURCE = SOURCES.address;

type Feature = { geometry?: { coordinates?: [number, number] }; properties?: Record<string, unknown> };

/** Propriétés utiles d'un résultat ; coordonnées WGS84 (lon, lat) ; x/y Lambert 93 et champs internes retirés. */
function feature(f: Feature) {
  const { x: _x, y: _y, _type, importance: _i, ...p } = f.properties ?? {};
  const [lon, lat] = f.geometry?.coordinates ?? [];
  return prune({ ...p, index: _type, lon, lat });
}

export function registerAdresse(server: McpServer) {
  server.registerTool(
    "adresse_geocoder",
    {
      title: "Adresse : géocoder ou normaliser",
      description:
        "Fiabilise une adresse postale française avec la Base Adresse Nationale (Géoplateforme IGN) : libellé normalisé, numéro, voie, code postal, " +
        "code commune INSEE, coordonnées et score de correspondance (0 à 1). Avec lat et lon sans q : géocodage inverse (adresse la plus proche). " +
        "index='poi' pour un lieu ou une unité administrative ; index='parcel' pour une parcelle cadastrale, par identifiant à 14 caractères " +
        "(département 2 + commune ou arrondissement 3 + préfixe 3 + section 2 + numéro 4, ex. '75103000AE0003') ou par departement + commune + section (+ numero). " +
        "Un score bas ou un type 'street'/'municipality' au lieu de 'housenumber' signale une adresse incomplète ou ambiguë : le dire à l'utilisateur. Sans clé.",
      inputSchema: z.strictObject({
        q: z.string().min(3).max(200).optional().describe("Adresse ou lieu à rechercher, ex. '20 av de Ségur 75007 Paris'"),
        lat: z.number().min(-90).max(90).optional(),
        lon: z.number().min(-180).max(180).optional(),
        index: z.enum(["address", "poi", "parcel"]).default("address"),
        code_postal: z.string().regex(/^\d{5}(,\d{5})*$/).optional().describe("Filtre code(s) postal(aux)"),
        code_insee: z.string().regex(/^[0-9AB]{5}(,[0-9AB]{5})*$/).optional().describe("Filtre code(s) commune INSEE"),
        departement: z.string().regex(/^(\d{2,3}|2[AB])(,(\d{2,3}|2[AB]))*$/).optional().describe("Filtre code(s) département (recherche directe)"),
        type: z.enum(["housenumber", "street", "locality", "municipality"]).optional().describe("Index address : niveau attendu"),
        commune: z.string().regex(/^\d{3}$/).optional().describe("Index parcel : code commune à 3 chiffres (sans le département)"),
        section: z.string().regex(/^[0-9A-Z]{1,2}$/).optional().describe("Index parcel : section cadastrale, ex. 'AE'"),
        numero: z.string().regex(/^\d{1,4}$/).optional().describe("Index parcel : numéro de parcelle"),
        limite: z.number().int().min(1).max(20).default(5),
      }),
      annotations: readOnly,
    },
    async (a, ctx) => {
      const parcelle = a.index === "parcel";
      const structuree = parcelle && !a.q && !!a.departement && !!a.commune;
      const inverse = !a.q && !structuree;
      if (inverse && (a.lat === undefined || a.lon === undefined)) {
        throw new Error("Fournir q (adresse), ou lat et lon (géocodage inverse), ou pour une parcelle departement + commune + section.");
      }
      const d = await request<{ features?: Feature[] }>(`${GEOCODAGE}/${inverse ? "reverse" : "search"}`, {
        service: SERVICE,
        query: {
          q: structuree ? "" : a.q,
          lat: a.lat,
          lon: a.lon,
          index: a.index,
          postcode: parcelle ? undefined : a.code_postal,
          citycode: parcelle ? undefined : a.code_insee,
          depcode: inverse || parcelle ? undefined : a.departement,
          departmentcode: parcelle ? a.departement : undefined,
          municipalitycode: parcelle ? a.commune?.padStart(3, "0") : undefined,
          section: parcelle ? a.section?.padStart(2, "0") : undefined,
          number: parcelle ? a.numero?.padStart(4, "0") : undefined,
          type: a.type,
          limit: a.limite,
          // Le mode autocomplétion (défaut de l'API) sert la saisie au fil de l'eau ; une adresse complète se géocode sans.
          autocomplete: inverse ? undefined : "0",
        },
        signal: ctx.mcpReq.signal,
      });
      const resultats = (d.features ?? []).map(feature);
      if (!resultats.length) return json({ source: SOURCES[a.index], resultats: [], message: "Aucun résultat : vérifier l'orthographe, ajouter le code postal ou la commune, ou essayer adresse_completer." });
      return json({ source: SOURCES[a.index], mode: inverse ? "inverse" : "direct", resultats });
    },
  );

  server.registerTool(
    "adresse_completer",
    {
      title: "Adresse : suggestions d'autocomplétion",
      description:
        "Propose des adresses ou lieux probables à partir d'un début de saisie (Géoplateforme IGN, BAN et BD TOPO®) : texte complet, code postal, commune, coordonnées. " +
        "Utile pour lever une ambiguïté ou retrouver une adresse partielle ; pour normaliser une adresse complète, préférer adresse_geocoder. Sans clé.",
      inputSchema: z.strictObject({
        texte: z.string().min(3).max(200),
        territoire: z.enum(["METROPOLE", "DOMTOM"]).optional(),
        departement: z.string().regex(/^(\d{2,3}|2[AB])(,(\d{2,3}|2[AB]))*$/).optional().describe("Filtre code(s) département, ex. '69'"),
        code_postal: z.string().regex(/^\d{5}(,\d{5})*$/).optional(),
        code_insee: z.string().regex(/^[0-9AB]{5}(,[0-9AB]{5})*$/).optional().describe("Filtre code(s) commune INSEE"),
        type: z.enum(["StreetAddress", "PositionOfInterest"]).optional().describe("StreetAddress = adresses, PositionOfInterest = lieux"),
        lon: z.number().min(-180).max(180).optional(),
        lat: z.number().min(-90).max(90).optional(),
        limite: z.number().int().min(1).max(15).default(5),
      }),
      annotations: readOnly,
    },
    async (a, ctx) => {
      const d = await request<{ status?: string; results?: Array<Record<string, unknown>> }>(`${GEOCODAGE}/completion/`, {
        service: SERVICE,
        query: {
          text: a.texte,
          // Le paramètre terr n'applique pas les codes département ou postaux (constaté le 30/11/2026) : filtres dédiés.
          terr: a.territoire,
          depcode: a.departement,
          zipcode: a.code_postal,
          citycode: a.code_insee,
          type: a.type,
          lonlat: a.lon !== undefined && a.lat !== undefined ? `${a.lon},${a.lat}` : undefined,
          maximumResponses: a.limite,
        },
        signal: ctx.mcpReq.signal,
      });
      const resultats = (d.results ?? []).map(({ x, y, country, classification: _c, ...r }) => prune({ ...r, type: country, lon: x, lat: y }));
      return json({ source: SOURCE, resultats, ...(resultats.length ? {} : { message: "Aucune suggestion : raccourcir ou corriger la saisie." }) });
    },
  );
}
