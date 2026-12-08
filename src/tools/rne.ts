/**
 * Registre national des entreprises (INPI) — données saisies des formalités, actes et comptes annuels.
 * Sources : documentations techniques INPI « Accéder aux formalités – données saisies JSON » v5.0 (août 2026),
 * « Accéder aux actes d'une entreprise » v4.0, « Accéder aux comptes annuels PDF et saisis » v6.1 (septembre 2026) ;
 * dictionnaire de données INPI (27/11/2026) pour les libellés (src/tools/rne-codes.ts, généré).
 * Accès : compte INPI avec accès API (identifiants du portail), données publiques uniquement.
 * Licence INPI : pas d'usage de prospection commerciale ; entreprises « non diffusibles » (diffusionINSEE = N) :
 * données non rediffusables ; opposition à la prospection (diffusionCommerciale = false) à respecter.
 */
import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import type { Credentials } from "../config.js";
import { json, prune, readOnly, window } from "../format.js";
import { rneRequest } from "../inpi.js";
import { CODES, POSTES } from "./rne-codes.js";

type O = Record<string, unknown>;
const SOURCE = "Registre national des entreprises (INPI), données publiques";
const siren = z.string().regex(/^\d{3}\s?\d{3}\s?\d{3}$/, "SIREN à 9 chiffres");
const net = (s: string) => s.replace(/\s/g, "");
const obj = (v: unknown): O | undefined => (v && typeof v === "object" && !Array.isArray(v) ? (v as O) : undefined);
const arr = (v: unknown): O[] => (Array.isArray(v) ? (v.filter((x) => obj(x)) as O[]) : []);
const lib = (table: string, code: unknown) => (code === null || code === undefined || code === "" ? undefined : (CODES[table]?.[String(code)] ?? String(code)));

/** Données personnelles non publiques ou sans utilité pour l'usage (minimisation) : jamais renvoyées. */
const SENSIBLES = new Set(["numeroSecu", "situationMatrimoniale", "conjoint", "roleConjoint", "beneficiaireEffectif", "optionRgpd", "confirmRnippMismatch"]);

function adresse(a: unknown) {
  const x = obj(a);
  if (!x) return undefined;
  const l = [[x.numVoie, x.indiceRepetition, x.typeVoie, x.voie].filter(Boolean).join(" "), x.complementLocalisation, x.distributionSpeciale, [x.codePostal, x.commune].filter(Boolean).join(" "), x.pays]
    .filter((s) => s && String(s).trim())
    .join(", ");
  return l || undefined;
}

function personne(p: O) {
  const ind = obj(p.individu);
  const d = obj(ind?.descriptionPersonne);
  const ent = obj(p.entreprise);
  return prune({
    type: lib("typeDePersonne", p.typeDePersonne),
    role: lib("roleEntreprise", p.roleEntreprise),
    second_role: lib("roleEntreprise", p.secondRoleEntreprise),
    nom: d ? [Array.isArray(d.prenoms) ? d.prenoms.join(" ") : undefined, d.nom].filter(Boolean).join(" ") || undefined : undefined,
    nom_usage: d?.nomUsage,
    naissance: d?.dateDeNaissance,
    denomination: ent?.denomination,
    siren: ent?.siren,
    date_effet: p.dateEffet,
  });
}

function etablissement(e: O) {
  const d = obj(e.descriptionEtablissement) ?? {};
  return prune({
    siret: d.siret,
    role: lib("rolePourEntreprise", d.rolePourEntreprise),
    enseigne: d.enseigne,
    nom_commercial: d.nomCommercial,
    adresse: adresse(e.adresse),
    fermeture: d.dateEffetFermeture,
    activites: arr(e.activites).map((a) =>
      prune({
        description: a.descriptionDetaillee,
        code_ape: a.codeApe,
        forme_exercice: lib("formeExercice", a.formeExercice),
        principale: a.indicateurPrincipal || undefined,
        debut: a.dateDebut,
        fin: a.dateFin,
        origine: lib("typeOrigine", obj(a.origine)?.typeOrigine),
      }),
    ),
  });
}

/** Synthèse lisible d'une formalité (état de l'entreprise) : identité, siège, capital, dirigeants, établissements. */
export function synthese(r: O) {
  const root = obj(r.formality) ?? r;
  const content = obj(root.content) ?? {};
  const pm = obj(content.personneMorale);
  const pp = obj(content.personnePhysique);
  const ex = obj(content.exploitation);
  const sujet = pm ?? pp ?? ex ?? {};
  const identite = obj(sujet.identite) ?? {};
  const ent = obj(identite.entreprise) ?? {};
  const desc = obj(identite.description) ?? {};
  const entrepreneur = obj(obj(identite.entrepreneur)?.descriptionPersonne);
  const nc = obj(content.natureCreation) ?? {};
  const etabs = [obj(sujet.etablissementPrincipal), ...arr(sujet.autresEtablissements)].filter((x): x is O => !!x);
  const avertissements: string[] = [];
  if (root.diffusionINSEE === "N" || r.diffusionINSEE === "N") {
    avertissements.push("Entreprise non diffusible (INSEE) : ses données ne peuvent pas être rediffusées ; usage interne uniquement.");
  }
  if (root.diffusionCommerciale === false || r.diffusionCommerciale === false) {
    avertissements.push("Opposition à la prospection commerciale (art. R. 123-320 C. com.) : ne pas utiliser à des fins de prospection.");
  }
  return prune({
    siren: root.siren ?? r.siren,
    mise_a_jour: r.updatedAt ?? root.updatedAt,
    avertissements,
    denomination: ent.denomination ?? (entrepreneur ? [Array.isArray(entrepreneur.prenoms) ? entrepreneur.prenoms.join(" ") : "", entrepreneur.nom].join(" ").trim() : undefined),
    sigle: desc.sigle,
    nom_commercial: ent.nomCommercial,
    type_personne: root.typePersonne ?? r.typePersonne,
    forme_juridique: lib("formeJuridique", ent.formeJuridique ?? nc.formeJuridique),
    forme_exercice: lib("formeExercice", content.formeExerciceActivitePrincipale),
    micro_entreprise: nc.microEntreprise || undefined,
    date_creation: nc.dateCreation,
    objet: desc.objet,
    capital: desc.montantCapital !== undefined && desc.montantCapital !== null ? { montant: desc.montantCapital, devise: desc.deviseCapital ?? "EUR", variable: desc.capitalVariable || undefined } : undefined,
    cloture_exercice: typeof desc.dateClotureExerciceSocial === "string" ? `${desc.dateClotureExerciceSocial.slice(0, 2)}/${desc.dateClotureExerciceSocial.slice(2)}` : undefined,
    duree_ans: desc.duree,
    nature_gerance: lib("natureGerance", desc.natureGerance),
    ess: desc.ess || undefined,
    societe_a_mission: desc.societeMission || undefined,
    capitaux_propres_inferieurs_moitie_capital: desc.continuationAvecActifNetInferieurMoitieCapital || undefined,
    siege: adresse(obj(sujet.adresseEntreprise)?.adresse),
    domiciliation: obj(obj(sujet.adresseEntreprise)?.caracteristiques)?.domiciliataire || undefined,
    cessation: content.evenementCessation ? { evenement: lib("evenementCessation", content.evenementCessation), nature: content.natureCessation } : undefined,
    dirigeants_et_associes: arr(obj(sujet.composition)?.pouvoirs).map(personne),
    etablissements: etabs.map(etablissement),
    noms_de_domaine: arr(identite.nomsDeDomaine).map((n) => n.nomDomaine),
    historique: Array.isArray(root.historique) ? (root.historique as unknown[]).slice(-30).map((h) => prune(h, SENSIBLES)) : undefined,
  });
}

/** Colonnes m1–m4 par type de bilan et page (documentation « comptes annuels » v6.1, partie E). */
const COLONNES: Record<string, Record<string, string[]>> = {
  C: {
    "1": ["brut_N", "amortissements_N", "net_N", "net_N-1"],
    "2": ["N", "N-1"],
    "3": ["france_N", "export_N", "total_N", "total_N-1"],
    "4": ["N", "N-1"],
    "6": ["debut_exercice", "dotations", "reprises", "fin_exercice"],
    "7": ["debut_exercice", "dotations", "reprises", "fin_exercice"],
    "8": ["brut", "a_1_an_au_plus", "de_1_a_5_ans", "a_plus_de_5_ans"],
    "11": ["N", "N-1"],
    "16": ["N", "N-1"],
  },
  S: { "1": ["brut_N", "amortissements_N", "net_N", "net_N-1"], "2": ["N", "N-1"], "3": ["N"], "4": ["N"], "5": ["N", "N-1"] },
};
const PAGES: Record<string, Record<string, string>> = {
  C: { "1": "bilan actif", "2": "bilan passif", "3": "compte de résultat", "4": "compte de résultat (suite)", "5": "immobilisations", "6": "amortissements", "7": "provisions", "8": "créances et dettes", "11": "affectation du résultat et renseignements divers", "16": "valeur ajoutée et effectifs" },
  S: { "1": "bilan actif et passif", "2": "compte de résultat", "3": "immobilisations, amortissements, plus et moins-values", "4": "provisions, amortissements dérogatoires, déficits", "5": "valeur ajoutée et effectifs" },
};
const montant = (s: unknown) => (typeof s === "string" && s.trim() !== "" && !Number.isNaN(Number(s)) ? Number(s) : undefined);
const SAISIE: Record<string, string> = { "0": "saisis sans anomalie", "00": "saisis sans anomalie", "1": "saisis avec incohérences comptables à la source", "1A": "saisis avec données manquantes à la source", "6": "saisis (reçus en double exemplaire)" };

export function comptes(b: O, pages?: string[]) {
  const bilan = obj(obj(b.bilanSaisi)?.bilan) ?? {};
  const id = obj(bilan.identite) ?? {};
  const type = String(id.codeTypeBilan ?? "");
  const code = String(id.codeSaisie ?? "");
  const detail = arr(obj(bilan.detail)?.pages).map((p) => {
    const num = String(Number(p.numero));
    const cols = COLONNES[type]?.[num];
    return {
      page: num,
      intitule: PAGES[type]?.[num],
      postes: arr(p.liasses).map((l) => {
        const vals = [l.m1, l.m2, l.m3, l.m4].map(montant);
        const valeurs = Object.fromEntries(vals.map((v, i) => [cols?.[i] ?? `m${i + 1}`, v]).filter(([, v]) => v !== undefined));
        return { code: l.code, libelle: POSTES[type]?.[num]?.[String(l.code)], ...valeurs };
      }),
    };
  });
  const voulues = pages?.length ? detail.filter((p) => pages.some((x) => (p.intitule ?? "").includes(x) || p.page === x)) : detail;
  return prune({
    siren: b.siren ?? id.siren,
    denomination: b.denomination ?? id.denomination,
    date_cloture: id.dateClotureExercice,
    date_cloture_N_1: id.dateClotureExerciceNMoins1,
    duree_mois: id.dureeExerciceN,
    date_depot: id.dateDepot ?? b.dateDepot,
    type_bilan: { C: "complet", S: "simplifié", K: "consolidé" }[type] ?? type,
    devise: id.codeDevise,
    confidentialite: b.confidentiality,
    code_confidentialite: id.codeConfidentialite,
    saisie: SAISIE[code] ?? (code ? `non saisis (code ${code}, voir la documentation INPI)` : undefined),
    activite_ape: id.codeActivite,
    greffe: id.codeGreffe,
    pages: voulues,
    note: COLONNES[type] ? undefined : "Libellés de postes disponibles pour les bilans complets (C) et simplifiés (S) uniquement : codes de la liasse fournis tels quels.",
  });
}

export function registerRne(server: McpServer, c: Credentials) {
  server.registerTool(
    "rne_entreprise",
    {
      title: "RNE (INPI) : fiche d'une entreprise",
      description:
        "État d'une entreprise au Registre national des entreprises (INPI), d'après ses formalités : dénomination, forme juridique, objet, capital, date de clôture, " +
        "siège, dirigeants et associés déclarés avec leur rôle, établissements et activités, cessation, avec les libellés officiels. date=AAAA-MM-JJ : état à une date passée. " +
        "brut=true : JSON complet des données publiques (par fenêtres de 20 000 caractères). Signale les entreprises non diffusibles et l'opposition à la prospection : " +
        "ne jamais utiliser ces données pour de la prospection. Nécessite un compte INPI (outil apis_publiques_identifiants).",
      inputSchema: z.strictObject({
        siren,
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("État à cette date (AAAA-MM-JJ)"),
        brut: z.boolean().default(false),
        debut: z.number().int().min(0).default(0).describe("brut=true : position de la fenêtre"),
      }),
      annotations: readOnly,
    },
    async (a, ctx) => {
      const r = await rneRequest<O>(c, `/companies/${net(a.siren)}`, { query: { date: a.date }, signal: ctx.mcpReq.signal });
      if (a.brut) {
        const w = window(JSON.stringify(prune(r, SENSIBLES)), a.debut);
        return json({ source: SOURCE, json: w.extrait, suite: w.suite });
      }
      return json({ source: SOURCE, ...(synthese(r) as O) });
    },
  );

  server.registerTool(
    "rne_documents",
    {
      title: "RNE (INPI) : actes et comptes annuels déposés",
      description:
        "Liste des documents déposés d'une entreprise au RNE (INPI) : actes (statuts, procès-verbaux, décisions, avec leur nature), comptes annuels en PDF et comptes " +
        "annuels saisis (données chiffrées, à lire avec rne_comptes_annuels). Pour chaque document : date de dépôt, date de clôture, type, confidentialité, identifiant. " +
        "Nécessite un compte INPI.",
      inputSchema: z.strictObject({ siren }),
      annotations: readOnly,
    },
    async (a, ctx) => {
      const r = await rneRequest<{ actes?: O[]; bilans?: O[]; bilansSaisis?: O[] }>(c, `/companies/${net(a.siren)}/attachments`, { signal: ctx.mcpReq.signal });
      const vivant = (d: O) => d.deleted !== true;
      const tri = (x: O, y: O) => String(y.dateDepot ?? "").localeCompare(String(x.dateDepot ?? ""));
      return json(
        prune({
          source: SOURCE,
          siren: net(a.siren),
          actes: arr(r.actes).filter(vivant).sort(tri).map((d) => ({ id: d.id, date_depot: d.dateDepot, types: arr(d.typeRdd).map((t) => [t.typeActe, t.decision].filter(Boolean).join(" — ")), libelle: d.libelle ?? lib("typeDocument", d.typeDocument), confidentialite: d.confidentiality })),
          comptes_annuels_pdf: arr(r.bilans).filter(vivant).sort(tri).map((d) => ({ id: d.id, date_cloture: d.dateCloture, date_depot: d.dateDepot, type_bilan: d.typeBilan, confidentialite: d.confidentiality })),
          comptes_annuels_saisis: arr(r.bilansSaisis).filter(vivant).sort(tri).map((d) => {
            const idt = obj(obj(obj(d.bilanSaisi)?.bilan)?.identite) ?? {};
            return { id: d.id, date_cloture: idt.dateClotureExercice, date_depot: d.dateDepot, type_bilan: idt.codeTypeBilan, confidentialite: d.confidentiality, code_saisie: idt.codeSaisie };
          }),
        }) ?? { source: SOURCE, siren: net(a.siren), message: "Aucun document déposé accessible." },
      );
    },
  );

  server.registerTool(
    "rne_comptes_annuels",
    {
      title: "RNE (INPI) : comptes annuels saisis (liasse)",
      description:
        "Données chiffrées des comptes annuels déposés au greffe (RNE, INPI), poste par poste avec le code et le libellé de la liasse : bilan actif et passif, compte de résultat, " +
        "immobilisations, amortissements, provisions, créances et dettes, affectation du résultat, effectifs ; colonnes N et N-1 (brut, amortissements, net…). " +
        "Indiquer le SIREN et l'année ou la date de clôture (défaut : dernier exercice saisi), ou l'identifiant donné par rne_documents. pages : filtre (ex. ['bilan', 'compte de résultat']). " +
        "Comptes confidentiels : seules les parties publiées sont disponibles. Nécessite un compte INPI.",
      inputSchema: z.strictObject({
        siren: siren.optional(),
        exercice: z.string().regex(/^\d{4}(-\d{2}-\d{2})?$/).optional().describe("Année (AAAA) ou date de clôture (AAAA-MM-JJ)"),
        id: z.string().min(4).optional().describe("Identifiant d'un compte annuel saisi (rne_documents)"),
        pages: z.array(z.string().min(1)).max(10).optional(),
      }),
      annotations: readOnly,
    },
    async (a, ctx) => {
      let id = a.id;
      if (!id) {
        if (!a.siren) throw new Error("Fournir siren (et éventuellement exercice) ou id.");
        const r = await rneRequest<{ bilansSaisis?: O[] }>(c, `/companies/${net(a.siren)}/attachments`, { signal: ctx.mcpReq.signal });
        const liste = arr(r.bilansSaisis)
          .filter((d) => d.deleted !== true)
          .map((d) => ({ id: String(d.id), cloture: String(obj(obj(obj(d.bilanSaisi)?.bilan)?.identite)?.dateClotureExercice ?? ""), depot: String(d.dateDepot ?? "") }))
          .filter((d) => !a.exercice || d.cloture.startsWith(a.exercice))
          .sort((x, y) => y.cloture.localeCompare(x.cloture) || y.depot.localeCompare(x.depot));
        if (!liste.length) {
          throw new Error(`RNE (INPI) : aucun compte annuel saisi${a.exercice ? ` pour l'exercice ${a.exercice}` : ""} pour ce SIREN (comptes non déposés, confidentiels ou non saisis). Voir rne_documents.`);
        }
        id = liste[0].id;
      }
      const b = await rneRequest<O>(c, `/bilans-saisis/${encodeURIComponent(id)}`, { signal: ctx.mcpReq.signal });
      return json({ source: `${SOURCE} — comptes annuels saisis par l'INPI`, id, ...(comptes(b, a.pages) as O) });
    },
  );
}
