#!/usr/bin/env python3
"""Génère src/tools/rne-codes.ts à partir des documents officiels de l'INPI :
  1. Dictionnaire de données INPI (xlsx, onglets de codes) ;
  2. Documentation technique « Accéder aux comptes annuels » (texte extrait par pdftotext -layout) :
     tableaux « Postes transmis / Signification des codes cerfa » (bilans complets C et simplifiés S).
Usage : python3 scripts/rne/generer-codes.py <dictionnaire.xlsx> <comptes_annuels.txt>
"""
import json, re, sys
import openpyxl

ONGLETS = ["roleEntreprise", "formeJuridique", "events", "evenementCessation", "motifCessation", "typeDePersonne",
           "rolePourEntreprise", "formeExercice", "natureGerance", "typeDocument", "typeOrigine", "registre",
           "succursaleOuFiliale", "statutPourFormalite", "modalitesDeControle"]

def codes(xlsx):
    wb = openpyxl.load_workbook(xlsx, read_only=True, data_only=True)
    out = {}
    for nom in ONGLETS:
        ws = wb[nom]
        table = {}
        for r in list(ws.iter_rows(values_only=True))[1:]:
            if r and r[0] is not None and len(r) > 1 and r[1] is not None:
                table[str(r[0]).strip()] = re.sub(r"\s+", " ", str(r[1])).strip()
        out[nom] = table
    return out

def postes(txt):
    lignes = open(txt, encoding="utf-8").read().splitlines()
    debut = [i for i, l in enumerate(lignes) if "Postes transmis / Signification" in l][-1]  # après le sommaire
    fin = next(i for i, l in enumerate(lignes) if "F. CODES DE SAISIE" in l and i > debut)
    out, type_bilan, page = {}, None, None
    for l in (x.replace("\f", "") for x in lignes[debut:fin]):
        m = re.search(r'Type bilan = "([A-Z])"', l)
        if m:
            type_bilan = m.group(1); continue
        m = re.search(r'page\s*"?(\d{1,2})"?\s*$', l.strip()) or re.search(r'= page "(\d{1,2})"', l)
        if m and "=" in l:
            page = str(int(m.group(1))); continue
        m = re.match(r"^\s{2,}(\S.*?\S)\s{2,}([A-Z0-9]{2,3})\s+([1-4](?:-[1-4])*)\s*$", l)
        if m and type_bilan in ("C", "S") and page:
            out.setdefault(type_bilan, {}).setdefault(page, {})[m.group(2)] = re.sub(r"\s+", " ", m.group(1))
    return out

c = codes(sys.argv[1])
p = postes(sys.argv[2])
entete = ("// Généré par scripts/rne/generer-codes.py depuis le dictionnaire de données INPI (27/11/2026) et la documentation\n"
          "// « Accéder aux comptes annuels » v6.1 (septembre 2026). Ne pas modifier à la main.\n")
with open("src/tools/rne-codes.ts", "w", encoding="utf-8") as f:
    f.write(entete)
    f.write("export const CODES: Record<string, Record<string, string>> = " + json.dumps(c, ensure_ascii=False, indent=0) + ";\n")
    f.write("export const POSTES: Record<string, Record<string, Record<string, string>>> = " + json.dumps(p, ensure_ascii=False, indent=0) + ";\n")
print({k: len(v) for k, v in c.items()})
print({t: {pg: len(v) for pg, v in d.items()} for t, d in p.items()})
