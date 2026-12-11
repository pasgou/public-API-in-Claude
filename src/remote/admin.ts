/**
 * Page d'administration des codes d'accès (/admin), utilisable depuis un navigateur, sans terminal ni GitHub.
 * Accès : code administrateur (ADMIN_CODES, ou code du stockage avec le rôle administrateur), session de 8 h dans un
 * cookie scellé (Path=/admin, HttpOnly, SameSite=Strict). Formulaires protégés par le contrôle Origin (main.ts).
 * Création, remplacement, révocation et suppression prennent effet immédiatement, sans redéploiement.
 */
import type { Request, Response } from "express";
import { fixedAdminIds, generateCode, hashCode, ID_PATTERN, isActive, isAdmin, listRecords, mutate, storeStatus, usageOf, verifyCode, type Identity } from "./access.js";
import { esc, layout } from "./pages.js";
import { open, seal } from "./seal.js";
import type { CodeRecord } from "./store.js";

const COOKIE = "apf_admin";
const SESSION = 8 * 3600;
const NOTE = "Page réservée aux administrateurs du connecteur. Les codes ne sont jamais conservés : seules leurs empreintes le sont.";

function session(req: Request): Identity | undefined {
  const raw = (req.headers.cookie ?? "").split(";").map((c) => c.trim()).find((c) => c.startsWith(`${COOKIE}=`));
  const s = raw ? open<Identity>("admin", decodeURIComponent(raw.slice(COOKIE.length + 1))) : undefined;
  return isAdmin(s) ? s : undefined;
}
const cookieAttrs = (req: Request) => `Path=/admin; HttpOnly; SameSite=Strict${req.secure ? "; Secure" : ""}`;

const field = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const dateFr = (iso?: string | number) => (iso ? new Date(iso).toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" }) : "—");
const jourFr = (d?: string) => (d ? d.split("-").reverse().join("/") : "—");

function send(res: Response, body: string, status = 200) {
  res.status(status).set("Cache-Control", "no-store").type("html").send(layout("Administration – API publiques françaises", body, NOTE));
}

function loginPage(res: Response, error?: string) {
  send(
    res,
    `<h1>Administration</h1><p class="sub">Gestion des codes d'accès au connecteur « API publiques françaises ».</p>
${error ? `<div class="card err">${esc(error)}</div>` : ""}
<form method="post" action="/admin/connexion" class="card"><label for="code" style="margin-top:0">Code administrateur</label>
<input id="code" name="code" type="password" autocomplete="off" spellcheck="false" required placeholder="APF-XXXX-XXXX-XXXX-XXXX">
<div class="actions"><button class="primary">Se connecter</button></div></form>`,
    error ? 401 : 200,
  );
}

/** Message prêt à envoyer à la personne ou à l'organisation (code par un canal sûr). */
function message(r: CodeRecord, code: string, base: string) {
  const org = r.type === "organisation";
  return `Bonjour,

Voici votre accès au connecteur « API publiques françaises » (Khétys).

Code d'accès : ${code}
${org ? "Ce code est commun à votre organisation : ne le transmettez qu'à ses membres.\n" : "Ce code est personnel : ne le transmettez pas.\n"}${r.expire ? `Il est valable jusqu'au ${jourFr(r.expire)} inclus.\n` : ""}
Claude (web, Desktop, mobile) : Paramètres → Connecteurs → Ajouter un connecteur personnalisé.
  Nom : API publiques FR — URL : ${base}/mcp
  Cliquer sur « Connecter », saisir le code d'accès, puis vos clés INSEE, PISTE ou INPI si vous en avez (facultatives), et « Autoriser ».
${org ? `Claude Team ou Enterprise : un propriétaire de l'organisation ajoute le connecteur une fois ; chaque membre clique ensuite sur « Connecter » et saisit ce code.\n` : ""}
Autre IA ou outil compatible MCP : déclarer l'URL ${base}/mcp.
  Si l'outil ne propose pas de connexion, créer un jeton personnel sur ${base}/jeton et le déclarer en en-tête « Authorization: Bearer <jeton> ».

Guide et liste des sources : ${base}/
`;
}

function codeCard(r: CodeRecord, code: string, base: string, verbe: string) {
  return `<div class="card" style="border-color:var(--ok)"><h2 style="margin-top:0">Code ${esc(verbe)} pour « ${esc(r.id)} »</h2>
<p>Affiché une seule fois : le copier maintenant. ${verbe === "remplacé" ? "Les connexions obtenues avec l'ancien code sont refusées dès maintenant ; chacun se reconnecte avec le nouveau." : ""}</p>
<p class="url" style="font-size:1.2rem;text-align:center">${esc(code)}</p>
<label for="msg">Message prêt à envoyer</label><textarea id="msg" rows="18" readonly onfocus="this.select()" style="font-size:.85rem">${esc(message(r, code, base))}</textarea>
<p class="hint">Envoyer le code par un canal sûr (messagerie interne, courrier à la personne elle-même) ; idéalement le code et le message par deux canaux distincts.</p></div>`;
}

function dashboard(res: Response, admin: Identity, base: string, o: { notice?: string; error?: string; card?: string } = {}) {
  const st = storeStatus();
  const all = listRecords();
  const actifs = all.filter((r) => r.actif);
  const inactifs = all.filter((r) => !r.actif);
  const use = (id: string) => {
    const u = usageOf(id);
    return u.vu ? `${u.appels} appel${u.appels > 1 ? "s" : ""} aujourd'hui${u.connexions ? `, ${u.connexions} connexion${u.connexions > 1 ? "s" : ""}` : ""}<br><span class="hint">dernier : ${dateFr(u.vu)}</span>` : "—";
  };
  const btn = (action: string, id: string, label: string, confirm: string, primary = false) =>
    `<form method="post" action="/admin/${action}" style="margin:0 0 4px" onsubmit="return confirm(${esc(JSON.stringify(confirm))})"><input type="hidden" name="id" value="${esc(id)}"><button${primary ? ' class="primary"' : ""} style="padding:4px 10px;font-size:.85rem;width:100%">${esc(label)}</button></form>`;
  const ligne = (r: (typeof all)[number], actions: string) =>
    `<tr><td><b>${esc(r.id)}</b>${r.note ? `<br><span class="hint">${esc(r.note)}</span>` : ""}<br><span class="hint">code émis le ${dateFr(r.remplace ?? r.cree)}</span></td><td>${r.type === "organisation" ? "organisation" : "personne"}${r.role === "admin" ? "<br><b>administrateur</b>" : ""}</td><td>${r.revoque ? `révoqué le ${dateFr(r.revoque)}` : r.expire ? `${r.actif ? "jusqu'au" : "expiré le"} ${jourFr(r.expire)}` : "sans limite"}</td><td>${use(r.id)}</td><td style="width:110px">${actions}</td></tr>`;
  const entete = `<tr><th>Identifiant</th><th>Type</th><th>Validité</th><th>Utilisation</th><th></th></tr>`;
  const table = (rows: string) => `<div style="overflow-x:auto"><table class="admin">${entete}${rows}</table></div>`;

  const etat = !st.label
    ? `<div class="card err">Aucun stockage des codes configuré : seuls les codes administrateurs fixes (ADMIN_CODES) fonctionnent, et aucun code ne peut être créé ici. Configurer CODES_SCW_SECRET_KEY et CODES_SCW_PROJECT_ID (voir README, « Contrôle d'accès »).</div>`
    : `<div class="card${st.error ? " err" : ""}"><p style="margin:0">Stockage : ${esc(st.label)}. ${st.error ? `<b>Lecture impossible</b> (${esc(st.error)}) : la dernière liste connue reste appliquée.` : `Liste lue le ${dateFr(st.loadedAt)} ; relue chaque minute.`} ${actifs.length} code(s) actif(s).</p></div>`;

  send(
    res,
    `<h1>Administration</h1><p class="sub">Codes d'accès au connecteur « API publiques françaises ». Connecté : <b>${esc(admin.u)}</b>.
<form method="post" action="/admin/deconnexion" style="display:inline"><button class="link" style="padding:0">Se déconnecter</button></form></p>
${o.error ? `<div class="card err">${esc(o.error)}</div>` : ""}${o.notice ? `<div class="card"><p style="margin:0">${esc(o.notice)}</p></div>` : ""}${o.card ?? ""}${etat}
<form method="post" action="/admin/creer" class="card"><h2 style="margin-top:0">Créer un code</h2>
<label for="id">Identifiant</label><input id="id" name="id" type="text" required maxlength="64" placeholder="prenom.nom, adresse électronique ou org.nom-de-l-organisation" spellcheck="false">
<p class="hint">Minuscules sans accent, chiffres, point, tiret, tiret bas, @ et + ; 64 caractères au plus. Apparaît dans le journal du serveur et sur cette page.</p>
<label>Type</label><div class="row" style="margin-top:0"><input type="radio" id="tp" name="type" value="personne" checked><label for="tp">Personne (code personnel)</label></div>
<div class="row" style="margin-top:4px"><input type="radio" id="to" name="type" value="organisation"><label for="to">Organisation (code commun aux membres, par exemple une organisation Claude Team ; identifiant préfixé « org. »)</label></div>
<div class="row"><input type="checkbox" id="ad" name="admin"><label for="ad">Administrateur (accès à cette page)</label></div>
<label for="note">Note (facultative)</label><input id="note" name="note" type="text" maxlength="120" placeholder="ex. Cabinet Exemple, 5 utilisateurs Claude Team">
<label for="exp">Expiration (facultative, incluse)</label><input id="exp" name="expire" type="date" style="max-width:220px">
<div class="actions"><button class="primary">Créer le code</button></div></form>
<div class="card"><h2 style="margin-top:0">Codes actifs</h2>${actifs.length ? table(`${actifs.map((r) => ligne(r, `${btn("remplacer", r.id, "Remplacer", `Remplacer le code de ${r.id} ? L'ancien code et ses connexions cessent de fonctionner immédiatement.`)} ${btn("revoquer", r.id, "Révoquer", `Révoquer ${r.id} ? Toutes ses connexions cessent de fonctionner immédiatement.`)}`)).join("")}`) : `<p class="hint" style="margin:0">Aucun code créé.</p>`}
<p class="hint">Utilisation (dernier appel, appels du jour, connexions distinctes) comptée depuis le dernier redémarrage du serveur.</p></div>
${inactifs.length ? `<div class="card"><h2 style="margin-top:0">Codes révoqués ou expirés</h2>${table(`${inactifs.map((r) => ligne(r, `${btn("remplacer", r.id, "Réactiver", `Réactiver ${r.id} avec un nouveau code ?`)} ${btn("supprimer", r.id, "Supprimer", `Supprimer définitivement ${r.id} de la liste ?`)}`)).join("")}`)}</div>` : ""}
<div class="card"><h2 style="margin-top:0">Administrateurs fixes</h2><p class="hint" style="margin-top:0">Codes de la variable ADMIN_CODES (secret GitHub, appliqué au déploiement) : ils restent valables même si le stockage est indisponible et ne se révoquent pas ici.</p>
<table class="admin"><tr><th>Identifiant</th><th>Utilisation</th></tr>${fixedAdminIds().map((id) => `<tr><td><b>${esc(id)}</b></td><td>${use(id)}</td></tr>`).join("")}</table></div>`,
  );
}

export function adminRoutes(base: string) {
  const guard = (h: (req: Request, res: Response, admin: Identity) => void | Promise<void>) => async (req: Request, res: Response) => {
    const admin = session(req);
    if (!admin) return loginPage(res, req.method === "POST" ? "Session expirée ou droits retirés : se reconnecter." : undefined);
    try {
      await h(req, res, admin);
    } catch (e) {
      dashboard(res, admin, base, { error: (e as Error).message });
    }
  };
  const target = (req: Request, list: CodeRecord[]) => {
    const id = field((req.body as Record<string, unknown>).id);
    const r = list.find((x) => x.id === id);
    if (!r) throw new Error(`Identifiant « ${id} » introuvable.`);
    return r;
  };

  return {
    get: (req: Request, res: Response) => {
      const admin = session(req);
      return admin ? dashboard(res, admin, base) : loginPage(res);
    },
    login: (req: Request, res: Response) => {
      const id = verifyCode(field((req.body as Record<string, unknown>).code));
      const known = isActive(id) ? id.u : undefined;
      if (!isAdmin(id)) {
        console.error(`[admin] connexion refusée${known ? ` (${known} : pas administrateur)` : ""}`);
        return loginPage(res, "Code invalide ou sans droit d'administration.");
      }
      console.error(`[admin] connexion ${id.u}`);
      res.append("Set-Cookie", `${COOKIE}=${seal("admin", id, SESSION)}; Max-Age=${SESSION}; ${cookieAttrs(req)}`);
      res.redirect(303, "/admin");
    },
    logout: (req: Request, res: Response) => {
      res.append("Set-Cookie", `${COOKIE}=; Max-Age=0; ${cookieAttrs(req)}`);
      res.redirect(303, "/admin");
    },
    create: guard(async (req, res, admin) => {
      const b = req.body as Record<string, unknown>;
      const type = b.type === "organisation" ? "organisation" : "personne";
      let id = field(b.id).toLowerCase();
      if (type === "organisation" && !id.startsWith("org.")) id = `org.${id}`;
      if (!ID_PATTERN.test(id)) throw new Error("Identifiant invalide : minuscules sans accent, chiffres, point, tiret, tiret bas, @ et + ; 64 caractères au plus.");
      if (fixedAdminIds().includes(id)) throw new Error(`« ${id} » est un administrateur fixe (ADMIN_CODES) : choisir un autre identifiant.`);
      const expire = field(b.expire);
      if (expire && !/^\d{4}-\d{2}-\d{2}$/.test(expire)) throw new Error("Date d'expiration invalide.");
      const code = generateCode();
      const r: CodeRecord = { id, h: hashCode(code), role: b.admin === "on" ? "admin" : "user", type, note: field(b.note).slice(0, 120) || undefined, cree: new Date().toISOString(), expire: expire || undefined };
      await mutate((list) => {
        if (list.some((x) => x.id === id)) throw new Error(`« ${id} » existe déjà : utiliser « Remplacer » ou « Réactiver ».`);
        list.push(r);
      });
      console.error(`[admin] ${admin.u} : création ${id}${r.role === "admin" ? " (administrateur)" : ""}`);
      dashboard(res, admin, base, { card: codeCard(r, code, base, "créé") });
    }),
    replace: guard(async (req, res, admin) => {
      const code = generateCode();
      const r = await mutate((list) => {
        const x = target(req, list);
        x.h = hashCode(code);
        x.remplace = new Date().toISOString();
        delete x.revoque;
        if (x.expire && x.expire < new Date().toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" })) delete x.expire;
        return { ...x };
      });
      console.error(`[admin] ${admin.u} : remplacement ${r.id}`);
      dashboard(res, admin, base, { card: codeCard(r, code, base, "remplacé") });
    }),
    revoke: guard(async (req, res, admin) => {
      const r = await mutate((list) => {
        const x = target(req, list);
        x.revoque = new Date().toISOString();
        return { ...x };
      });
      console.error(`[admin] ${admin.u} : révocation ${r.id}`);
      if (r.id === admin.u) return loginPage(res, "Votre propre code vient d'être révoqué.");
      dashboard(res, admin, base, { notice: `« ${r.id} » révoqué : toutes ses connexions sont refusées dès maintenant.` });
    }),
    remove: guard(async (req, res, admin) => {
      const id = await mutate((list) => {
        const x = target(req, list);
        if (!x.revoque && (!x.expire || x.expire >= new Date().toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" }))) throw new Error("Révoquer le code avant de le supprimer.");
        list.splice(list.indexOf(x), 1);
        return x.id;
      });
      console.error(`[admin] ${admin.u} : suppression ${id}`);
      dashboard(res, admin, base, { notice: `« ${id} » supprimé de la liste.` });
    }),
  };
}
