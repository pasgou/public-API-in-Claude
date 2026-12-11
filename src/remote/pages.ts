/** Pages HTML du serveur distant : accueil (installation dans Claude) et connexion (saisie et test des identifiants). */
import type { Credentials } from "../config.js";
import type { Check } from "./check.js";
import { modules } from "../tools/statut.js";

export const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Charte Khétys (skill charte-documentaire) : brun #AF6422, orange #F28B30, crème #F7EFE8, encre #111827, Lato. */
const CSS = `
@font-face{font-family:Lato;font-weight:400;font-display:swap;src:url(/static/fonts/lato-latin-400-normal.woff2) format("woff2")}
@font-face{font-family:Lato;font-weight:700;font-display:swap;src:url(/static/fonts/lato-latin-700-normal.woff2) format("woff2")}
:root{--ancre:#AF6422;--accent:#F28B30;--teinte:#F7EFE8;--encre:#111827;--gris:#6B6F74;--ligne:#E7DCD2;--ok:#1F7A3D;--ko:#C0392B}
*{box-sizing:border-box}html,body{margin:0;background:#fff;overflow-x:clip}
body{color:var(--encre);font:16px/1.5 Lato,Calibri,"Segoe UI",sans-serif;position:relative;overflow-x:hidden;min-height:100vh}
.vague-haut,.vague-bas{position:absolute;left:-10%;width:120%;height:220px;background:var(--teinte);z-index:0}
.vague-haut{top:-120px;border-radius:0 0 55% 45%/0 0 120px 80px}
.vague-bas{bottom:-150px;border-radius:45% 55% 0 0/80px 120px 0 0}
.page{position:relative;z-index:1;max-width:760px;margin:0 auto;padding:24px 16px 120px}
header{display:flex;align-items:flex-end;gap:16px;padding-bottom:14px}
header img{height:64px;width:auto}
.baseline{color:var(--accent);font-weight:700;font-size:.8rem;max-width:200px;line-height:1.3}
.filet{position:relative;height:4px;margin:0 0 28px}
.filet::before{content:"";position:absolute;left:0;right:0;bottom:0;height:1px;background:var(--ancre)}
.filet::after{content:"";position:absolute;left:0;bottom:0;width:72px;height:3px;background:var(--accent)}
h1{font-size:1.6rem;color:var(--ancre);margin:0 0 4px}h2{font-size:1.1rem;color:var(--ancre);margin:28px 0 8px}
.sub{color:var(--gris);margin:0 0 24px}
.card{background:#fff;border:1px solid var(--ligne);border-radius:4px;padding:20px;margin:16px 0}
label{display:block;font-weight:700;margin:14px 0 4px}
input[type=text],input[type=password],input[type=date],textarea{width:100%;padding:10px 12px;border:1px solid var(--ligne);border-radius:4px;background:#fff;color:var(--encre);font:inherit}
input:focus{outline:2px solid var(--accent);outline-offset:1px}
.hint{color:var(--gris);font-size:.9rem;margin:4px 0 0}.row{display:flex;gap:8px;align-items:center;margin-top:12px}.row label{margin:0;font-weight:400}
.actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:24px}
button{font:inherit;padding:10px 18px;border-radius:4px;border:1px solid var(--ancre);background:#fff;color:var(--ancre);cursor:pointer}
button.primary{background:var(--ancre);color:#fff;font-weight:700}button.link{border:none;background:none;color:var(--gris);text-decoration:underline}
table{width:100%;border-collapse:collapse;font-size:.95rem}th{background:var(--ancre);color:#fff;text-align:left;padding:8px 6px}
td{text-align:left;padding:8px 6px;border-bottom:1px solid var(--ligne);vertical-align:top}tr:nth-child(odd) td{background:#FBF8F5}
td:not(:last-child){white-space:nowrap}td:last-child{overflow-wrap:anywhere}
.modules td{white-space:normal;overflow-wrap:normal}.admin td{white-space:normal;overflow-wrap:break-word}.modules td:last-child{width:38%}
.ok{color:var(--ok);font-weight:700}.warn{color:var(--ancre);font-weight:700}.ko{color:var(--ko);font-weight:700}.err{border-color:var(--ko);color:var(--ko)}
code,.url{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.9rem;background:var(--teinte);padding:2px 6px;border-radius:4px;word-break:break-all}
.url{display:block;padding:10px 12px;margin:8px 0}a{color:var(--ancre)}ol{padding-left:20px}
.onglets{margin:16px 0}.onglets>input[type=radio]{position:absolute;opacity:0;pointer-events:none}
.barre{display:flex;flex-wrap:wrap;gap:4px;border-bottom:2px solid var(--ancre)}
.barre label{margin:0;padding:8px 12px;font-size:.95rem;border:1px solid var(--ligne);border-bottom:none;border-radius:4px 4px 0 0;cursor:pointer;background:#fff;color:var(--encre)}
.panneau{display:none;border:1px solid var(--ligne);border-top:none;padding:20px;background:#fff}
#t-insee:checked~.barre label[for=t-insee],#t-piste:checked~.barre label[for=t-piste],#t-inpi:checked~.barre label[for=t-inpi],#t-libres:checked~.barre label[for=t-libres],#t-stockage:checked~.barre label[for=t-stockage]{background:var(--ancre);color:#fff;border-color:var(--ancre)}
#t-insee:focus-visible~.barre label[for=t-insee],#t-piste:focus-visible~.barre label[for=t-piste],#t-inpi:focus-visible~.barre label[for=t-inpi],#t-libres:focus-visible~.barre label[for=t-libres],#t-stockage:focus-visible~.barre label[for=t-stockage]{outline:2px solid var(--accent);outline-offset:2px}
#t-insee:checked~.p-insee,#t-piste:checked~.p-piste,#t-inpi:checked~.p-inpi,#t-libres:checked~.p-libres,#t-stockage:checked~.p-stockage{display:block}
.puce{display:inline-block;margin-left:6px;padding:1px 6px;border-radius:4px;font-size:.75rem;font-weight:400;background:var(--teinte);color:var(--ancre)}
.puce.vide{background:#F0F1F1;color:var(--gris)}.puce.ok{background:#E3F1E8;color:var(--ok)}.puce.warn{background:var(--teinte)}.puce.error{background:#F8E1DE;color:var(--ko)}
label[for^=t-] .puce{border:1px solid currentColor}
footer{color:var(--gris);font-size:.8rem;margin-top:40px;text-align:center}footer b{color:var(--ancre)}
`;

export const layout = (title: string, body: string, note = "Les identifiants saisis sont chiffrés dans vos jetons de connexion ; le serveur ne les conserve pas.") => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><link rel="icon" href="/static/logo-khetys.png"><title>${esc(title)}</title><style>${CSS}</style></head><body>
<div class="vague-haut"></div><div class="vague-bas"></div><div class="page">
<header><a href="/"><img src="/static/logo-khetys.png" alt="Khétys"></a><div class="baseline">Éveil et Formation à la Gestion d'Entreprise</div></header><div class="filet"></div>
<main>${body}</main>
<footer><p>Service proposé par <b>Khétys</b> · <a href="https://www.khetys.com" rel="noopener">khetys.com</a> · <a href="https://github.com/pasgou/public-API-in-Claude" rel="noopener">code source</a></p>
<p>Outil indépendant, non édité par les administrations concernées. ${note}</p></footer>
</div></body></html>`;

/** Un module par ligne, généré depuis la liste des modules (apis_publiques_statut) : la page suit les ajouts. */
const MODULES = `<table class="modules"><tr><th>Module</th><th>Accès</th></tr>
${modules({})
  .map((m) => `<tr><td>${esc(m.module)}</td><td>${m.acces === "libre" ? "sans identifiant" : esc(m.acces)}</td></tr>`)
  .join("\n")}</table>`;

export function homePage(mcpUrl: string) {
  const base = mcpUrl.replace(/\/mcp$/, "");
  return layout(
    "API publiques françaises",
    `<h1>API publiques françaises pour Claude et les autres IA</h1><p class="sub">Légifrance, Judilibre, BOFiP, Sirene, Annuaire des entreprises, BODACC, BOAMP, RNE, ratios financiers, indices INSEE, adresses, annuaire de l'administration et data.gouv.fr, avec citation des sources officielles.</p>
<div class="card"><h2 style="margin-top:0">Accès réservé</h2>
<p style="margin:0">Ce serveur est réservé aux personnes et organisations autorisées par Khétys. La connexion demande un <b>code d'accès</b> remis par l'administrateur du connecteur : un code personnel, ou un code commun à votre organisation. Sans code, aucun outil n'est utilisable.</p></div>
<div class="card"><h2 style="margin-top:0">Claude (web, Desktop, mobile, Cowork, Claude Code)</h2>
<ol><li><b>Paramètres → Connecteurs → Ajouter un connecteur personnalisé</b>. Nom : <code>API publiques FR</code> ; URL du serveur :<span class="url">${esc(mcpUrl)}</span></li>
<li>Cliquer sur <b>Connecter</b> : la page de connexion de ce serveur s'ouvre. Saisir le code d'accès, puis les identifiants d'administration souhaités (facultatifs), <b>Tester</b>, puis <b>Autoriser</b>.</li>
<li>Pour ajouter ou changer une clé plus tard : Paramètres → Connecteurs → ce connecteur → <b>Déconnecter</b>, puis <b>Connecter</b>. Sur le même navigateur, le code d'accès n'est pas redemandé.</li></ol>
<p class="hint"><b>Offres Team et Enterprise :</b> un propriétaire de l'organisation ajoute le connecteur une seule fois ; chaque membre clique ensuite sur <b>Connecter</b> et saisit le code d'accès (personnel ou commun à l'organisation) et ses propres clés. Les clés d'un membre ne sont jamais partagées. La connexion reste active tant qu'elle sert au moins une fois tous les 30 jours.</p></div>
<div class="card"><h2 style="margin-top:0">Autres IA et outils compatibles MCP</h2>
<p style="margin-top:0">Tout client MCP « Streamable HTTP » peut utiliser l'URL ci-dessus.</p>
<ul><li><b>Client avec connexion OAuth</b> (connecteurs ou serveurs MCP distants des autres assistants, éditeurs de code) : ajouter l'URL ; le client découvre seul le serveur d'autorisation, s'enregistre et ouvre la même page de connexion.</li>
<li><b>Client sans OAuth</b> (en-tête fixe seulement) : créer un jeton personnel sur <a href="${esc(base)}/jeton">${esc(base)}/jeton</a>, puis le déclarer dans le client comme en-tête <code>Authorization: Bearer &lt;jeton&gt;</code>. Le jeton vaut 90 jours ; il contient vos clés chiffrées : le traiter comme un mot de passe.</li></ul></div>
<div class="card"><h2 style="margin-top:0">Modules</h2>${MODULES}
<p class="hint">Obtenir les identifiants : <a href="https://portail-api.insee.fr/" rel="noopener">portail-api.insee.fr</a> (application « simple », souscription API Sirene, plan Public) ; <a href="https://piste.gouv.fr/" rel="noopener">piste.gouv.fr</a> (application PRODUCTION, CGU Légifrance et JUDILIBRE acceptées avant la souscription) ; <a href="https://data.inpi.fr/" rel="noopener">data.inpi.fr</a> (compte INPI avec accès API, pour le RNE).</p></div>`,
  );
}

type Onglet = "insee" | "piste" | "inpi" | "libres" | "stockage";

export function authorizePage(o: {
  form: string; client: string; values?: Credentials; checks?: Check[]; error?: string;
  remember?: boolean; requested?: string[]; prefilled?: boolean;
  /** local = page servie par le serveur local (Claude Desktop, Claude Code) : enregistrement dans le trousseau ;
   *  jeton = page /jeton du serveur distant (jeton personnel pour un client sans OAuth). */
  mode?: "distant" | "local" | "jeton"; action?: string;
  /** Code d'accès (serveur distant) : id = identité déjà vérifiée, code = valeur saisie à conserver, error = champ en erreur. */
  access?: { id?: string; code?: string; error?: boolean };
}) {
  const local = o.mode === "local";
  const jeton = o.mode === "jeton";
  const v = o.values ?? {};
  const fin = (x?: string) => (x ? `…${esc(x.slice(-4))}` : "");
  const modulesDe: Record<"insee" | "piste" | "inpi", string[]> = { insee: ["Sirene"], piste: ["PISTE", "Légifrance", "Judilibre"], inpi: ["RNE (INPI)"] };
  const tests = (t: "insee" | "piste" | "inpi") => (o.checks ?? []).filter((c) => modulesDe[t].includes(c.module));
  const niveau = (t: "insee" | "piste" | "inpi") => {
    const l = tests(t).map((c) => c.level);
    return l.includes("error") ? "error" : l.includes("warn") ? "warn" : l.length ? "ok" : undefined;
  };
  const puce = (t: "insee" | "piste" | "inpi", valeur?: string) => {
    const n = niveau(t);
    if (n) return `<span class="puce ${n}">${n === "ok" ? "OK" : n === "warn" ? "indisponible" : "échec"}</span>`;
    return valeur ? `<span class="puce">enregistrée ${fin(valeur)}</span>` : `<span class="puce vide">non renseignée</span>`;
  };
  const tableTests = (t: "insee" | "piste" | "inpi") => {
    const l = tests(t);
    return l.length
      ? `<table style="margin-top:16px">${l
          .map((c) => `<tr><td>${esc(c.module)}</td><td class="${c.level === "ok" ? "ok" : c.level === "warn" ? "warn" : "ko"}">${c.level === "ok" ? "OK" : c.level === "warn" ? "Indisponible" : "Échec"}</td><td>${esc(c.message)}</td></tr>`)
          .join("")}</table>`
      : "";
  };
  // Onglet ouvert : celui en échec, sinon INSEE.
  const ouvert: Onglet = niveau("insee") === "error" ? "insee" : niveau("piste") === "error" ? "piste" : niveau("inpi") === "error" ? "inpi" : "insee";
  const radio = (id: Onglet) => `<input type="radio" name="onglet" id="t-${id}"${ouvert === id ? " checked" : ""}>`;

  const acces = local ? "" : `<div class="card${o.access?.error ? " err" : ""}"><label for="code" style="margin-top:0">Code d'accès</label>
<input id="code" name="access_code" type="password" autocomplete="off" spellcheck="false" placeholder="APF-XXXX-XXXX-XXXX-XXXX" value="${esc(o.access?.code)}"${o.access?.id ? "" : " required"}>
<p class="hint">${o.access?.id ? `Accès déjà vérifié sur ce navigateur (<b>${esc(o.access.id)}</b>) : le champ peut rester vide.` : "Code personnel ou commun à votre organisation, remis par l'administrateur du connecteur. Obligatoire, vérifié avant tout test d'identifiants."}</p></div>`;
  const etat = o.checks || o.error ? "" : local
    ? `<div class="card"><p style="margin:0">${o.prefilled ? "Identifiants actuellement enregistrés dans le trousseau, préremplis. Modifiez seulement ce qui change ; un champ vidé retire la clé correspondante." : "Aucun identifiant enregistré dans le trousseau de cet ordinateur."}</p></div>`
    : o.prefilled
    ? `<div class="card"><p style="margin:0">Identifiants de votre dernière connexion sur ce navigateur, préremplis. Modifiez seulement ce qui change ; un champ vidé retire la clé correspondante.</p></div>`
    : `<div class="card"><p style="margin:0">Ce navigateur ne conserve pas d'identifiants d'une connexion précédente. Si vous en aviez déjà enregistré, ressaisissez tous ceux à conserver : un champ laissé vide retire la clé correspondante.</p></div>`;

  return layout(
    "Connexion – API publiques françaises",
    `<h1>${jeton ? "Jeton personnel" : "Connexion"}</h1><p class="sub">${local
      ? "Identifiants du connecteur local « API publiques françaises », communs à Claude Desktop et Claude Code."
      : jeton
      ? "Jeton à déclarer dans un client MCP qui ne gère pas la connexion OAuth (en-tête <code>Authorization: Bearer</code>). Il contient, chiffrés, les identifiants saisis ci-dessous."
      : `Demande d'accès de <b>${esc(o.client)}</b> au serveur « API publiques françaises ».`} Chaque administration a son onglet ; tous ses identifiants sont facultatifs.</p>
${o.error ? `<div class="card err">${esc(o.error)}</div>` : ""}${etat}
<form method="post" action="${esc(o.action ?? "/authorize")}"><input type="hidden" name="form" value="${esc(o.form)}">
${acces}
<div class="onglets">${radio("insee")}${radio("piste")}${radio("inpi")}${radio("libres")}${radio("stockage")}
<div class="barre" role="tablist">
<label for="t-insee">INSEE · Sirene ${puce("insee", v.inseeApiKey)}</label>
<label for="t-piste">PISTE · Légifrance, Judilibre ${puce("piste", v.pisteClientId)}</label>
<label for="t-inpi">INPI · RNE ${puce("inpi", v.inpiUsername)}</label>
<label for="t-libres">Sans clé</label>
<label for="t-stockage">Stockage</label>
</div>
<div class="panneau p-insee"><h2 style="margin-top:0">Sirene — Institut national de la statistique (INSEE)</h2>
<label for="insee">Clé API</label><input id="insee" name="insee_api_key" type="password" autocomplete="off" value="${esc(v.inseeApiKey)}" spellcheck="false">
<p class="hint">portail-api.insee.fr → Applications → votre application (mode « simple ») → Souscriptions → API Sirene, plan Public. Gratuite, sans expiration.</p>${tableTests("insee")}</div>
<div class="panneau p-piste"><h2 style="margin-top:0">Légifrance et Judilibre — plateforme PISTE (DILA, Cour de cassation)</h2>
<label for="pid">Client ID</label><input id="pid" name="piste_client_id" type="text" autocomplete="username" value="${esc(v.pisteClientId)}" spellcheck="false">
<label for="psec">Client Secret</label><input id="psec" name="piste_client_secret" type="password" autocomplete="current-password" value="${esc(v.pisteClientSecret)}" spellcheck="false">
<div class="row"><input id="psb" name="piste_sandbox" type="checkbox"${v.pisteSandbox ? " checked" : ""}><label for="psb">Identifiants de bac à sable (SANDBOX)</label></div>
<p class="hint">piste.gouv.fr → application PRODUCTION → Identifiants OAuth. Accepter les CGU de Légifrance et JUDILIBRE avant de les cocher dans l'application. Le gestionnaire de mots de passe de votre navigateur peut enregistrer ce couple.</p>${tableTests("piste")}</div>
<div class="panneau p-inpi"><h2 style="margin-top:0">Registre national des entreprises — INPI</h2>
<label for="iu">Adresse électronique du compte INPI</label><input id="iu" name="inpi_username" type="text" inputmode="email" autocomplete="username" value="${esc(v.inpiUsername)}" spellcheck="false">
<label for="ip">Mot de passe INPI</label><input id="ip" name="inpi_password" type="password" autocomplete="current-password" value="${esc(v.inpiPassword)}" spellcheck="false">
<p class="hint">Identifiants de votre compte INPI (portail data.inpi.fr / e-procédures), avec l'accès API activé sur data.inpi.fr. Donne accès aux formalités, actes et comptes annuels déposés (données publiques). Usage de prospection commerciale interdit par la licence INPI.</p>${tableTests("inpi")}</div>
<div class="panneau p-libres"><h2 style="margin-top:0">Toujours disponibles</h2>
<table><tr><th>Source</th><th>Administration</th></tr>
<tr><td>Annuaire des entreprises</td><td>DINUM</td></tr><tr><td>BODACC</td><td>DILA</td></tr><tr><td>BOAMP</td><td>DILA</td></tr><tr><td>Ratios financiers (comptes déposés)</td><td>DGE, INPI</td></tr><tr><td>BOFiP-Impôts</td><td>DGFiP</td></tr><tr><td>Adresses (géocodage)</td><td>IGN, Géoplateforme</td></tr><tr><td>Annuaire de l'administration</td><td>DILA</td></tr><tr><td>Indices et séries (ILC, ILAT, IRL, ICC, IPC, SMIC)</td><td>INSEE</td></tr><tr><td>data.gouv.fr</td><td>DINUM</td></tr></table>
<p class="hint">Aucun identifiant d'administration : ces outils fonctionnent dès la connexion${local ? "" : " (code d'accès)"}.</p></div>
<div class="panneau p-stockage"><h2 style="margin-top:0">Où sont conservées vos clés ?</h2>
${local ? `<p>Dans le trousseau de cet ordinateur (Keychain sur macOS, gestionnaire d'identifiants sur Windows, Secret Service sous Linux), sous le service « api-publiques-fr ». Claude Desktop et Claude Code les y lisent ; elles ne quittent l'ordinateur que vers l'administration concernée, à chaque appel.</p>
<p class="hint" style="margin:0">Pour les modifier plus tard : demander à Claude « modifie mes identifiants API publiques », ou lancer api-publiques-fr-config.</p></div>` : jeton ? `<p>Nulle part sur ce serveur. Elles sont chiffrées (AES-256-GCM) dans le jeton personnel affiché une seule fois à l'étape suivante ; seul ce serveur peut le déchiffrer, au moment de chaque appel.</p>
<p>Le jeton vaut 90 jours. Pour changer une clé, en créer un nouveau et remplacer l'ancien dans le client. Un jeton est révoqué avec le code d'accès qui l'a obtenu.</p></div>` : `<p>Nulle part sur ce serveur. Elles sont chiffrées (AES-256-GCM) dans les jetons de connexion que ce serveur remet à l'application (Claude ou autre IA), qui les conserve pour votre seul compte ; seul ce serveur peut les déchiffrer, au moment de chaque appel. Avec Claude, le connecteur fonctionne ainsi sur le web, Desktop, mobile et Cowork sans nouvelle saisie.</p>
<p>Pour ajouter ou changer une clé : dans l'application, déconnecter puis reconnecter le connecteur (Claude : Paramètres → Connecteurs → ce connecteur → Déconnecter, puis Connecter) ; cette page se rouvre. Pour retirer l'accès : déconnecter le connecteur, ou révoquer la clé sur le portail de l'administration.</p>
<p class="hint" style="margin:0">Organisation (Claude Team, Enterprise) : chaque membre a sa propre connexion et ses propres clés, même avec un code d'accès commun.</p></div>`}
</div>
${local ? "" : `<div class="card"><div class="row" style="margin-top:0"><input id="rem" name="remember" type="checkbox"${o.remember ? " checked" : ""}><label for="rem">Mémoriser mes clés sur ce navigateur (90 jours)</label></div>
<p class="hint">Sans cette case, les clés restent chiffrées dans un cookie de ce navigateur jusqu'à sa fermeture, pour préremplir ce formulaire. À éviter sur un poste partagé.</p></div>`}
<div class="actions"><button class="primary" name="action" value="autoriser">${local ? "Enregistrer dans le trousseau" : jeton ? "Créer le jeton" : "Autoriser"}</button><button name="action" value="tester">Tester les identifiants</button><button class="link" name="action" value="refuser" formnovalidate>${local || jeton ? "Annuler" : "Refuser"}</button></div>
</form>`,
    local ? "Les identifiants restent dans le trousseau de cet ordinateur." : undefined,
  );
}

export function errorPage(message: string) {
  return layout("Erreur – API publiques françaises", `<h1>Connexion impossible</h1><div class="card err">${esc(message)}</div>`);
}

/** Page de fin pour la page locale (enregistrement ou annulation). */
export function messagePage(titre: string, message: string) {
  return layout(titre, `<h1>${esc(titre)}</h1><div class="card"><p style="margin:0">${esc(message)}</p></div>`, "Les identifiants restent dans le trousseau de cet ordinateur.");
}

/** Jeton personnel : affiché une seule fois, jamais conservé par le serveur. */
export function tokenPage(token: string, expires: Date, mcpUrl: string) {
  const fin = expires.toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" });
  return layout(
    "Jeton personnel – API publiques françaises",
    `<h1>Jeton personnel</h1><p class="sub">Affiché une seule fois : le copier maintenant dans la configuration du client. Valable jusqu'au ${esc(fin)}.</p>
<div class="card"><label for="tok" style="margin-top:0">Jeton</label><textarea id="tok" readonly rows="6" style="width:100%;font-family:ui-monospace,Menlo,monospace;font-size:.8rem;padding:10px;border:1px solid var(--ligne);border-radius:4px" onfocus="this.select()">${esc(token)}</textarea></div>
<div class="card"><h2 style="margin-top:0">Déclaration dans le client MCP</h2>
<table><tr><td>URL du serveur</td><td><code>${esc(mcpUrl)}</code></td></tr><tr><td>Transport</td><td>Streamable HTTP</td></tr><tr><td>En-tête</td><td><code>Authorization: Bearer &lt;jeton&gt;</code></td></tr></table>
<p class="hint">Le jeton donne accès au serveur et contient vos identifiants d'administration chiffrés : le traiter comme un mot de passe, ne pas le placer dans un dépôt de code ni un fichier partagé ; préférer une variable d'environnement si le client le permet. Il cesse de fonctionner à son échéance ou dès que le code d'accès qui l'a obtenu est révoqué.</p></div>`,
  );
}
