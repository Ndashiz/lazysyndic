# LazySyndic

> La copropriété en pilote automatique.

Application web de gestion de copropriété pour **syndic bénévole** : import des
relevés bancaires, catégorisation automatique, suivi des paiements par
copropriétaire, budget & clés de répartition, et génération du rapport d'AG.

## Architecture

- **Front statique** (HTML/CSS/JS, sans build) — `index.html`, `app.js`, `db.js`,
  `ui.js` (barre du haut, notifications, blocs de la page de garde),
  `signature.js` (PV en PDF, lecture des signatures), `statement.js` (relevé de compte PDF),
  `charges.js` (calcul des charges par poste), `convocation.js` (convocation à l'AG : e-mail
  mis en page, brouillon `.eml`, PDF avec procuration), `banque.html` (retour de la banque
  après l'accord de synchronisation bancaire).
- **Pont serveur** (`bridge/`, Node sans dépendance, sur le VPS) : expose la copro à Jarvis et,
  en option, synchronise la banque via Enable Banking ([`bridge/README.md`](bridge/README.md)).
- **Design system** : repris de `Ndashiz/lazysyndic-refined` (maquette Lovable) —
  jetons, composants et correspondance écran par écran dans [`DESIGN.md`](DESIGN.md).
- **Présentation** : `decouvrir/` — page marketing autonome (aucune dépendance au
  backend). Un visiteur sans session qui ouvre `index.html` y est renvoyé ; le
  bouton « Se connecter » revient sur `?connexion`. Identité visuelle : `brand/`.
- **Backend partagé** : [Supabase](https://supabase.com) (Postgres + Auth + RLS).
  Les données sont partagées entre les copropriétaires ; l'écriture est réservée
  au syndic (rôle `admin`), la lecture aux membres invités.
- **Connexion** : email + mot de passe ou lien magique.

> Les données réelles vivent dans Supabase. Ce dépôt ne contient que du code et
> des **données de démonstration anonymisées** (noms fictifs).

## Périmètre

Import du relevé Swan/Syndic4you (CSV, PDF en édition française ou anglaise, ou
liste copiée-collée depuis l'app Swan), ou synchronisation bancaire via Enable Banking
(voir plus bas) → catégorisation par règles & alias →
tableau de bord (réserve, soldes, qui-paie-quoi, dépenses par catégorie,
pense-bête) → budget & clés de répartition → générateur de rapports PDF (AG,
compte de paiement, résultats, Annexes 2/3/4) → calcul des charges par poste → relevé de compte PDF à envoyer aux
copropriétaires → assemblées générales, de la convocation au PV signé (voir ci-dessous).

Un virement entrant est rattaché à un copropriétaire dans cet ordre : la règle apprise
sur son libellé exact (une attribution faite à la main), puis le nom d'un copropriétaire,
court ou complet, en mot entier dans le libellé ou la note, puis les règles apprises par
sous-chaîne, puis les libellés intégrés. Un nom dans le libellé l'emporte donc sur une
règle plus courte que lui. Une entrée dont aucun copropriétaire n'est reconnu reste « à catégoriser »
au lieu de devenir une recette de charges : un remboursement ou un versement d'un tiers se voit. Code : bloc `OWNER-DETECT` d'`app.js` ; tests :
`node --test tests/owner.test.mjs` (aucune dépendance).

## Assemblées générales et signature des PV

1. **Ordre du jour** — points titrés et documentés, majorité requise par point. « Proposer l'ordre
   du jour standard » ajoute d'un coup ce qu'une AG ordinaire ramène chaque année, sans doubler
   l'existant : approbation des comptes de l'exercice écoulé (soldes au 31/12 repris), décharge au
   syndic, désignation du commissaire aux comptes (art. 3.91), approbation du budget prévisionnel
   (montants du budget préparé et Annexe 4), mandat du syndic, divers. Chaque point reste modifiable.
   À la finalisation de l'AG, la décision sur « Approbation du budget prévisionnel N » remonte dans le
   budget N : adopté, il porte « Approuvé par l'AG du … » à l'écran, dans l'Annexe 4 et sur les appels
   de fonds (et il est publié de fait) ; rejeté, il reste soumis à une prochaine assemblée. Une ligne
   de chronologie garde la trace dans les deux cas.
2. **Convocation** — un e-mail mis en page aux couleurs de LazySyndic (nom du
   copropriétaire, date, heure, lieu, ordre du jour, règles de la séance : délai, quorum,
   procurations, votes, documents, PV) et, en pièce jointe, la **convocation complète
   avec le formulaire de procuration** (PDF, deux pages, instructions de vote par point).
   Pour tous les copropriétaires ou nominativement pour un seul (e-mails et lots dans
   Copropriétaires & clés › Copropriétaires & lots) : « Aperçu » montre le message tel qu'il sera
   reçu ; « Composer » ouvre la messagerie du syndic (`mailto:`) avec les destinataires,
   copie le modèle à coller dans le message (⌘V) et télécharge le PDF à joindre ;
   « Copier pour Outlook » ne fait que la copie ; « Fichier .eml » est un brouillon
   Outlook prêt à partir (`X-Unsent`), PDF et rendez-vous `.ics` déjà joints, le symbole
   en image inline (`cid:`). Contrôle du délai légal de 15 jours (art. 3.87 §3). Code :
   `convocation.js` (texte, HTML, `.eml`, `.ics`, PDF — sans DOM ni réseau) ; tests :
   `node --test tests/convocation.test.mjs`.
3. **Présences** — présent / représenté (mandataire) / excusé / absent, quorum, et
   **bureau de séance** (président = un copropriétaire, secrétaire).
4. **Séance** — votes et notes par point. Décompte selon l'art. 3.88 : majorité des
   voix **exprimées** par les présents et représentés, abstentions non comptées ;
   l'unanimité se compte sur tous les copropriétaires.
5. **PV signé** via [Dokobit](https://app.dokobit.com/), **offre gratuite** (pas d'API) :
   LazySyndic fige le PV en PDF (empreinte SHA-256 gardée), on le fait signer sur
   Dokobit (itsme ou carte eID), puis on réimporte le PDF signé : `signature.js` lit
   les signatures PAdES, vérifie l'intégrité et coche les signataires attendus
   (art. 3.87 §10). Le suivi continue dans l'historique après la clôture de l'AG.
   L'offre gratuite couvre 3 signatures par mois, chaque signataire compte.

**Tableaux dans le texte d'un point** (étape 1) **et dans les notes de séance** (étape 4) : un
tableau collé depuis Excel, Numbers ou une page web reste un tableau ; « Insérer un tableau » en
crée un, et les outils (+ Ligne, + Colonne…) apparaissent quand le curseur est dedans ; Tab et
Entrée passent d'une cellule à l'autre. Le texte enregistré reste du texte brut (aucun changement
de base) : un tableau y est une suite de lignes à tabulations, la première étant l'en-tête. Le
PV (PDF et Word) et la convocation (e-mail, texte, PDF) redessinent le tableau : montants à
droite, « Total » en gras, en-tête répété d'une page à l'autre. Code : `richtext.js` (`LSText`,
sans DOM ni réseau) et `rtMount` dans `app.js` ; tests : `node --test tests/richtext.test.mjs`.

Prérequis : lancer [`supabase/ag.sql`](supabase/ag.sql) à la main (colonnes
`bureau` / `signature` / `email`, bucket privé `ls-docs`). Tests du lecteur de
signatures : `node --test tests/signature.test.mjs`.

## Contrats en cours (Annexe 1)

Écran **Contrats & prestataires** › « Contrats en cours (PDF) » : télécharge en un clic la liste des
contrats qui lient la copropriété (nom, référence, fournisseur, description), suivie des contrats
clôturés quand il y en a. Code : `contracts.js` (modèle pur + PDF dessiné avec pdf-lib, chargée à la
demande) ; tests : `node --test tests/contracts.test.mjs`.

## Comptabilité : trois sous-pages

L'écran **Comptabilité** se lit en trois temps. Les sous-pages se choisissent dans la **barre latérale**,
sous l'entrée de l'écran affiché (elles ne sont pas répétées en haut de la page ; le titre de la page et
le fil d'Ariane disent laquelle est ouverte). Lien profond `#cpta?tab=pay|exo|chg` :

1. **Paiement des charges** — les versements des copropriétaires, exercice par exercice.
2. **Exercice en cours** — le budget voté face à ce qui est déjà dépensé, poste par poste
   (voté, dépensé, reste, avancement, avec le repère « part de l'année écoulée »), puis l'analyse
   des flux de trésorerie et la clôture des exercices. Un budget publié est figé : une dépense que
   personne n'avait prévue se suit par un **poste non prévu** (nom, catégorie de la comptabilité,
   raison), gardé à côté du budget, qui ne change pas. Les dépenses qu'aucun poste ne reprend sont
   listées par catégorie, avec « En faire un poste non prévu ». Calcul : `LSCharges.tracking`
   (`charges.js`, pur) ; tests : `node --test tests/charges.test.mjs`. Prérequis en ligne :
   [`supabase/postes-imprevus.sql`](supabase/postes-imprevus.sql) (colonne `ls_settings.budget_extras`) ;
   sans elle l'écran le dit et n'enregistre rien.
3. **Calcul des charges** — la préparation du budget (ci-dessous), le fonds de réserve, la
   répartition, les provisions et l'Annexe 4.

L'écran **Copropriétaires & clés** (ancien « Budget & copropriétaires ») ne garde que le référentiel :
copropriétaires, lots et clés de répartition, en deux sous-pages de la barre latérale
(`#budget?tab=own|keys`). Code : `SUBPAGES`, `showSubPage`, `syncSubnav` dans `app.js`.

## Calcul des charges

Écran **Comptabilité** › « Calcul des charges ». Un budget par exercice
(flèches ‹ ›) ; l'écran s'ouvre sur l'année qui suit celle en cours, puisque la prévision
se prépare pour l'année d'après sur le réel à ce jour. Un budget est fait de postes de dépense :

- **Poste** : un nom, une **catégorie de la comptabilité** (une catégorie entière ou une
  sous-catégorie) ou « nouveau poste » sans historique. Le lien est **1 pour 1** : une
  catégorie déjà reprise par un poste est grisée pour les autres, et une catégorie entière
  exclut ses sous-catégories, pour qu'aucune dépense ne compte deux fois.
- **Clé de répartition** : **Millièmes** (au prorata des quotités) ou **Individuelle**
  (parts égales, chaque copropriétaire une fois).
- **Bénéficiaire** : le fournisseur du poste, texte libre, proposé d'après le tiers le plus
  fréquent des dépenses de la catégorie (les libellés bancaires et les références ne comptent
  pas) ; repris sous le poste dans l'Annexe 4.
- **Annexe 4** en trois parties qui se lisent de la même façon : 1 · fonds de roulement
  (charges courantes du compte de paiement : estimé N-1, réel, delta, budget N, puis la part de
  chaque copropriétaire en colonnes, total et mensualité), 2 · fonds de réserve (à constituer,
  durée, appel N, part de chacun), 3 · total par copropriétaire. En tête : le nom, l'adresse et
  le numéro d'entreprise de la copropriété, saisis dans **Copropriétaires & lots › Copropriété**
  (colonnes `copro_name` / `copro_addr` / `copro_kbo`, [`supabase/budget.sql`](supabase/budget.sql)
  à lancer à la main).
- **Brouillon / publié** : un budget reste un brouillon, visible du seul syndic (charges, réserve
  et répartition), jusqu'à « Publier le budget » ; les copropriétaires voient alors « le syndic
  prépare le budget » et arrivent sur le dernier budget publié. Ce n'est pas l'écran qui cache le
  brouillon : la table `ls_budgets` (une ligne par exercice) ne livre à un copropriétaire que les
  budgets publiés (RLS). L'appliquer aux provisions le publie aussi. L'Annexe 4 d'un brouillon est
  marquée comme telle et ne sort que pour le syndic.
- **Publié = figé** : postes, fonds de réserve et marge passent en lecture seule, et la base refuse
  toute modification (trigger `ls_budgets_guard`). Le seul chemin pour corriger est « Repasser en
  brouillon » (journalisé) ; si le budget est appliqué aux provisions, le geste annule l'application
  dans le même temps — le dû de chacun reste tel quel jusqu'à une nouvelle application — et une
  approbation d'AG tombe.
- **Répartition figée à la publication** : le budget publié emporte un instantané des
  copropriétaires (clé, nom court, quotité) et de la base du minimum légal du moment. L'Annexe 4,
  la répartition et « Appliquer aux provisions » s'y tiennent, quoi qu'il arrive ensuite aux
  quotités ; l'écran dit ce qui a changé depuis (arrivé, parti, quotité modifiée), et un
  copropriétaire arrivé depuis reste hors répartition (dû à saisir dans Provisions) tant que le
  budget n'est pas republié.
- **Postes groupés par catégorie** de la comptabilité (Énergie, Assurance, Frais ACP…), les
  postes sans catégorie en dernier.
- **Estimé pour N-1** : ce qui avait été budgété l'an dernier pour la même catégorie, sinon le
  même nom (voir plus bas), à côté du réel.
- **Réel N-1** : dépenses nettes du compte de paiement dans la catégorie (remboursements
  déduits), ramenées à 12 mois par une **formule façon tableur** modifiable poste par poste,
  par défaut `[réel à ce jour] × 12 ÷ [mois couverts]`. Un registre commencé en mars compte
  10 mois, pas 12. Un nouveau poste n'a pas de réel.
- **Delta N-1** : estimé − réel, en rouge quand le budget est dépassé.
- **Estimation N** : par formule, par défaut `[réel] × (1 + [marge])` avec une **marge** en %
  propre au budget (3 % si rien n'est saisi), ou montant saisi à la main (la formule s'efface).
  Sous chaque estimation, une **explication du calcul** en texte libre, reprise dans l'Annexe 4.
  Une formule ne connaît que des nombres, des champs entre crochets (réel, réel à ce jour,
  mois couverts, moyenne mensuelle, réel précédent, budget précédent, marge), + − × ÷, les
  parenthèses et le % : jamais de code (`LSCharges.evalFormula`). À la publication, les
  estimations calculées sont figées : un relevé importé ensuite ne change plus un budget publié.

« Proposer les postes depuis le réel » crée un poste par catégorie dépensée l'année
précédente. Les dépenses qu'aucun poste ne reprend sont signalées sous le tableau. La
prévision est répartie par copropriétaire au centime près, et « Appliquer aux provisions »
en fait le « dû — paiement » de chacun : le suivi des paiements et des retards s'y fie. Le dû
est annuel, le versé l'est aussi : le suivi compare le dû de l'exercice en cours (l'année
civile) aux versements datés de cet exercice, et reporte ce que les exercices précédents ont
laissé quand leur dû est connu (`ownerLedger`, même règle dans le bridge ; voir « Versements des
copropriétaires et dû par exercice »).
L'Annexe 4 du rapport d'AG reprend ce budget dès qu'il a des postes.

**Fonds de réserve** (même écran, carte suivante) : des postes à constituer sur le compte
de réserve, par exemple « Isoler la façade ». Chacun a un montant, une durée en mois (à
partir de janvier de l'exercice) et une clé. L'appel de l'année = montant ÷ durée × mois
couverts dans l'année ; la somme des années redonne le montant au centime. « Reprendre le
budget » d'un exercice précédent recopie les postes de réserve encore en cours. Une ligne
automatique « Contribution minimum légale » complète l'appel de chaque copropriétaire
jusqu'à 5 % de ses charges communes ordinaires de **l'exercice précédent** (art. 3.86 §3 :
le réel N-1 de chaque poste ramené à 12 mois, réparti selon la clé du poste ; la prévision N
sert de base tant qu'il n'y a pas de réel, et l'Annexe 4 le dit), et baisse quand les autres
postes appellent déjà plus. « Appliquer aux provisions » remplit alors le dû du compte de
paiement et celui du compte de réserve.

Prérequis : lancer [`supabase/budgets.sql`](supabase/budgets.sql) à la main (table `ls_budgets`,
RLS, trigger ; reprend les budgets de l'ancienne colonne `ls_settings.charges` puis la vide). Sans
la table, l'app retombe sur l'ancienne colonne. Code : `charges.js` (calcul pur, instantané des
copropriétaires compris) ; tests : `node --test tests/charges.test.mjs` (aucune dépendance).

## Rapprochement bancaire

Fiche du compte (écran **Comptes bancaires**) : le solde calculé **à la date du dernier relevé
validé** est comparé à la clôture que ce relevé annonce ; un mouvement plus récent que le relevé
n'est jamais un écart (il est compté à part). Quand il y a un écart, la fiche dit ce qui peut
l'expliquer : une ligne en trop du montant exact (« Voir »), deux lignes identiques (un relevé importé
deux fois), une ligne du montant manquant qui attend sa validation ou qui est à la corbeille
(« Restaurer »), un solde d'ouverture qui s'écarte de l'ouverture du premier relevé. La chaîne des
relevés validés (fichiers déposés et synchros bancaires) est vérifiée : chacun doit s'ouvrir là où le
précédent s'est fermé, sinon un relevé manque entre les deux. Le bilan affiché à la validation d'un
relevé reprend les mêmes explications. Code : `recon.js` (pur) ; tests : `node --test tests/recon.test.mjs`.

## Appels de fonds

Écran **Comptabilité** › Calcul des charges › « Provisions attendues par copropriétaire »,
une fois le budget appliqué : un bouton **PDF** et un bouton **E-mail** par copropriétaire, et « Tous les
appels de fonds en un PDF » (une page par copropriétaire). L'appel reprend le dû de l'exercice
(charges courantes et fonds de réserve), l'**échéancier** au centime selon la périodicité du
copropriétaire (mensuelle par défaut, trimestrielle ou annuelle, réglée dans Copropriétaires & lots),
l'IBAN du compte de paiement et la **communication structurée** du copropriétaire. L'e-mail est un
brouillon `.eml` aux couleurs du design, PDF joint, prêt à partir depuis la messagerie du syndic.

La communication structurée belge (`+++123/4567/89012+++`, contrôle mod 97) est attribuée une fois
pour toutes par « Attribuer les communications structurées » (Copropriétaires & lots) et ne change
jamais : elle figure sur chaque appel, et un virement qui la porte est attribué à son copropriétaire
avant toute autre règle (étape 0 de `detectOwner`, app et bridge). Le suivi des charges payées
attend chaque copropriétaire à ses échéances, pas tous au mois. « Ma situation » montre à chacun
son montant, l'IBAN et sa communication, et lui donne son appel en PDF.

Prérequis : lancer [`supabase/calls.sql`](supabase/calls.sql) à la main (colonnes `ls_owners.ogm` et
`periodicity`, reprises dans le baseline). Code : `calls.js` (pur : OGM, échéancier, modèle, PDF) ;
tests : `node --test tests/calls.test.mjs` (aucune dépendance).

## Mouvements hors comptes de l'ACP

Une dépense de l'immeuble payée ailleurs que sur les comptes de l'ACP (l'assurance incendie
réglée directement à l'assureur, par exemple) se saisit dans **Comptes bancaires › Hors comptes**.
Elle entre dans `ls_transactions` avec `account = 'ext'` :

- elle **compte dans la comptabilité** : sa catégorie, les totaux et le compte de résultats des
  rapports, avec une ligne « dont hors comptes de l'ACP » ;
- elle **ne touche aucun compte** : ni solde, ni rapprochement, ni relevé de compte, ni synchro
  bancaire, ni trésorerie de l'écran Comptabilité. Tout cela filtre sur `'pay'` ou `'res'` ;
- elle **reste hors du budget** : `charges.js` ne lit que le compte de paiement, le « réel » d'un
  poste et les appels de provisions ne bougent pas.

Piège à connaître : partout où le code écrit `acct==='res' ? … : …`, tout ce qui n'est pas la
réserve tombe sur le compte de paiement. Un nouveau geste par compte doit traiter `'ext'` à part
(`EXT`, `isExt`, `acctNom` dans `app.js`).

Prérequis : lancer [`supabase/hors-comptes.sql`](supabase/hors-comptes.sql) à la main (la colonne
`account` n'acceptait que `'pay'` et `'res'`). Sans lui, l'ajout est refusé par la base et l'app
dit quoi lancer. Un exercice clôturé refuse aussi l'ajout : il faut le rouvrir.

## Versements des copropriétaires et dû par exercice

**Comptabilité › Paiement des charges** montre, pour un exercice (année civile), ce que
chacun a versé sur ce qu'il doit : une barre par compte (paiement, réserve) et un repère pour ce
qui est attendu à ce jour. Une échéance compte une fois son mois terminé
(`LSCalls.expectedToDate`) : en avril, trois mensualités sont attendues. Le report des exercices
précédents est dit à part, hors barre.

Le dû est celui **de l'exercice**, pas celui du moment. Les provisions en vigueur
(`ls_owners.due_pay` / `due_res`) sont un seul jeu de montants, alors que le budget N+1 se prépare,
et parfois s'applique, pendant l'année N. `ls_settings.dues_by_year` garde donc ce que chacun
devait, exercice par exercice (`duesOf`, `syncDues`, `freezeDues` dans `app.js`) :

- l'exercice des provisions en vigueur (`duesYear` : l'année en cours, ou l'exercice ultérieur dont
  le budget est déjà appliqué) y est recopié à chaque changement du dû ;
- appliquer le budget d'un exercice ultérieur ne touche donc pas au suivi de l'exercice en cours ;
- la clôture d'un exercice fige son dû : plus rien ne l'écrase ensuite.

Un exercice dont le dû n'a jamais été enregistré n'affiche que ses versements.

Le grand livre de l'app (`ownerLedger` : accueil, provisions, « Ma situation », relances, rapport
d'AG) suit la même règle, pour l'exercice en cours par défaut :

- `solde` = report + versé − dû de l'année : ce qui reste à recevoir d'ici la fin de l'exercice ;
- `retard` = attendu à ce jour − versé − report : ce qui devrait déjà être payé. **« En retard » se
  dit du retard, jamais du solde** : en cours d'année, le solde est négatif pour tout le monde ;
- la relance réclame le retard, et l'appel de fonds d'un exercice reprend le dû de cet exercice.

Le pont Jarvis (`bridge/alerts.js`, `bridge/dashboard.js`) applique la même règle, portée à
l'identique : même dû par exercice, mêmes échéances échues (jour civil de Bruxelles), même seuil.
Son alerte « impayé » réclame le retard, et son identifiant change à chaque nouvelle échéance
impayée (`pay-<copropriétaire>-<exercice>-<échéances échues>`).

Prérequis : lancer [`supabase/exercices-du.sql`](supabase/exercices-du.sql) à la main (une colonne
`dues_by_year`). Sans lui, la vue fonctionne pour l'exercice en cours et prévient que le dû d'un
exercice serait perdu au prochain budget appliqué.

## Exercices comptables

Écran **Comptabilité** › Exercice en cours › carte « Exercices » : une ligne par année civile, avec les soldes
d'ouverture et de clôture des deux comptes. Un exercice se clôture quand l'année est finie,
l'exercice précédent clôturé, les deux comptes rapprochés sur un relevé qui couvre le 31/12, et
sans brouillon en attente ; la carte dit sinon ce qui manque. « Clôturer » fige les soldes,
archive le rapport financier de l'année tel quel (consultable ensuite par « Rapport archivé »)
et note l'AG qui a approuvé les comptes. Les mouvements de l'exercice sont alors **verrouillés
par la base** (trigger `ls_transactions_closed_period`) : montant, date, compte, catégorie, tiers,
attribution, suppression et validation d'un brouillon sont refusés ; seuls le drapeau et le
commentaire restent libres. L'interface masque ces gestes (cadenas dans la liste) et refuse
d'avance ; « Rouvrir » lève le verrou pour corriger, puis on re-clôture.

Prérequis : lancer [`supabase/periods.sql`](supabase/periods.sql) à la main (table `ls_periods`,
fonction et trigger ; repris dans `migrations/000_baseline.sql`). Sans lui, la carte s'affiche mais
la clôture échoue avec le message « lancez supabase/periods.sql ».

## Documents PDF — design system

Tous les documents imprimés parlent le même langage : jetons, formats et composants dans
[`pdf.js`](pdf.js) (`LSPdf`, pur, `node --test tests/pdf.test.mjs`), feuille d'impression A4
dans [`pdf.css`](pdf.css), règles et état de migration dans [`PDF_DESIGN.md`](PDF_DESIGN.md).
Le budget prévisionnel (Annexe 4) est le document de référence : synthèse, fonds de roulement
et fonds de réserve avec la part de chaque copropriétaire, total par copropriétaire, modèle pur
`LSCharges.annexModel`. Les rapports d'AG et de comptes partagent l'en-tête et le pied ; le
relevé, le PV et la convocation (pdf-lib) ont les mêmes jetons à disposition.

## Relevé de compte (PDF)

Écran **Comptes bancaires** › « Relevé de compte (PDF) » (carte des rapports, ou lien
dans la fiche d'un compte). On choisit le compte (paiement, réserve ou les deux) et la
période : depuis la dernière AG, l'année en cours, l'exercice précédent, tout
l'historique ou deux dates libres. La période est celle du champ « Rapports — période ».

Le PDF reprend, pour chaque compte : la **date d'extraction**, le **nom du compte**,
le **titulaire**, l'IBAN, le solde au début de la période, les entrées, les sorties,
le **solde disponible** à la fin de la période et **toutes les transactions** avec le
solde après chaque mouvement. Avec les deux comptes, une synthèse des soldes ouvre le
document. Le PDF est un vrai fichier (pdf-lib), pas une impression du navigateur.

- **Titulaire** : saisi dans la fiche du compte ; sinon lu sur le dernier relevé
  bancaire validé ; sinon le nom de la copropriété. La saisie demande
  [`supabase/releve.sql`](supabase/releve.sql), à lancer à la main.
- **Envoi** : le syndic peut préparer un brouillon d'e-mail (`.eml`) adressé aux
  copropriétaires (mêmes adresses que la convocation), PDF en pièce jointe. Il s'ouvre
  dans la messagerie, prêt à partir.
- Les mouvements postérieurs au dernier relevé importé n'y figurent pas encore : la
  fenêtre et le PDF le signalent.

Code : `statement.js` (chiffres et PDF, sans DOM) ; tests :
`node --test tests/statement.test.mjs` (avec `npm i --no-save pdf-lib@1.17.1 pdfjs-dist@3.11.174`).

## Synchronisation bancaire (Enable Banking)

Écran **Import** › carte « Synchronisation bancaire » (syndic seulement). Au lieu de déposer un
relevé, on connecte la banque une fois : les mouvements arrivent ensuite d'eux-mêmes, toutes les
quelques heures, et **entrent directement dans les comptes**, comme ceux d'un fichier déposé. Personne
ne valide : le syndic les relit et les corrige quand il veut, en pratique à l'étape 1 de l'AG, carte
« Relire les mouvements ». Seules les lignes datées d'un exercice clôturé restent de côté, la base
les refuse.

- **Connexion** : nom de la banque (tel qu'Enable Banking l'écrit), pays, type de compte →
  « Connecter la banque » → la banque demande son accord (soldes et mouvements, lecture seule) et
  ramène sur `banque.html`, qui rend la main à l'app. L'accord dure jusqu'à 180 jours selon la
  banque ; la carte et une alerte Jarvis préviennent 14 jours avant l'échéance.
- **Rangement** : le pont range les lignes avec les mêmes règles, alias et détection du
  copropriétaire qu'un import (`bridge/classify.js`, port de `classifyImported` ;
  `tests/classify.test.mjs` compare les deux). Une ligne non reconnue entre « à catégoriser ».
- **Panne** : le pont interroge Enable Banking toutes les 15 minutes, sans passer par la banque. Après
  deux échecs, une synchro ratée depuis 20 h, un accord expiré ou un pont arrêté, l'app affiche une
  bannière sur chaque écran (`bankProblem`) ; sauf pour un pont arrêté, Jarvis sonne aussi.
- **Comptes** : reconnus par leur IBAN (appris à l'import ou saisi dans la fiche du compte) ; un
  compte inconnu attend un choix dans la carte.
- **Doublons** : une ligne déjà importée par fichier n'est pas recomptée (même compte, même
  montant, dates à 3 jours près, libellé le plus proche d'abord), et inversement quand un fichier
  est déposé après une synchro. Un mouvement synchronisé puis supprimé ne revient pas.
- **Rapprochement** : le solde donné par la banque sert de clôture au relevé ; la fiche du
  compte le compare au solde calculé.
- **Historique** : sous la carte, « Historique des synchros » liste les 50 dernières, avec ce qui
  les a déclenchées (automatique, à la demande, connexion, outil du VPS), le résultat (mouvements
  arrivés par compte, rien de nouveau, échec et son message), les lignes déjà connues et les soldes
  de la banque. Une synchro sans nouveauté y figure aussi (table `ls_bank_syncs`, écrite par le pont).

Le navigateur ne détient aucun secret : la clé privée Enable Banking vit sur le VPS, dans le pont
([`bridge/README.md`](bridge/README.md#bank-sync-enable-banking) : mise en place, outil `eb.js`).
Supabase sert de boîte aux lettres entre l'app et le pont (table `ls_bank_links`, baseline §12).

**Swan** : proposée par Enable Banking sous le nom « Swan », en Belgique et en France, comptes
professionnels seulement, accord de 180 jours, marquée « bêta » chez eux. La liste publique de leur
site ne la montre pas : seule l'API (`node bridge/eb.js banks BE swan`, application active) fait
foi. Les deux comptes de la copropriété ont été liés via « Swan (Belgium) » le 26/10/2026 : dans
la carte, saisir Swan · Belgique · Professionnel.

## Mise en place du backend

Voir [`supabase/SETUP.md`](supabase/SETUP.md) et [`supabase/schema.sql`](supabase/schema.sql).
Copier `config.example.js` en `config.js` et y renseigner l'URL + la clé anon
Supabase.
