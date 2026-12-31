// Interface texts in French and English, and the language switch.
// The choice is saved in the browser; the first visit follows the browser's language.
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Arrival } from "./api";

export type Lang = "fr" | "en";

const en = {
  // Page
  pageTitle: "Belib' Forecast: Paris EV charging availability",
  langName: "English",
  switchTo: "Passer en français",

  // Header and live data
  liveUnavailable: "Live data unavailable",
  liveLoading: "Loading live data",
  liveUpdated: "Paris, updated",
  liveRefreshFailed: (error: string) => `Live data could not be refreshed (${error}).`,
  showingLastData: "Showing the last data received.",
  retrying: "Retrying every minute.",
  loadingStations: "Loading stations",
  noStationFilters: "No station matches these filters.",
  noStationCurrentFilters: "No station matches the current filters.",
  searchAndDetails: "Search and details",
  showMoreMap: "Show more map",
  showDetails: "Show details",

  // Arrival time
  arrivalLabel: (a: Arrival): string => (a === 0 ? "Now" : a === 60 ? "In 1 hour" : `In ${a} min`),
  arrivalShort: (a: Arrival): string => (a === 0 ? "Now" : a === 60 ? "1 hour" : `${a} min`),
  arriving: "Arriving",
  arrivalAndFilters: "Arrival time and filters",
  showingLive: "Showing",
  liveAvailability: "live availability",
  predictionUnavailable: "Prediction unavailable",
  showingLiveInstead: ", showing live availability",
  loadingPrediction: "Loading the prediction",
  showingThe: "Showing the",
  prediction: "prediction",
  updated: "updated",

  // Filters and legend
  connector: "Connector",
  anyConnector: "Any",
  connectorName: (c: string): string => c,
  fastOnly: (kw: number) => `Fast only (${kw} kW+)`,
  updating: "Updating",
  mapLegend: "Map legend",
  legendChance: "Chance of a free charger",
  legendLive: "Live status",
  legend80: "80% or more",
  legend50: "50 to 80%",
  legendUnder50: "Under 50%",
  legendNoPrediction: "No prediction",
  legendFree: "A charger is free",
  legendBusy: "All chargers busy",
  legendOut: "Out of service",

  // Key figures
  keyFigures: "Key figures",
  stationsLabel: "Charging stations",
  inParis: "in Paris",
  availablePoints: (fast: boolean): string => (fast ? "Available fast points" : "Available points"),
  ofTotal: (total: string) => `of ${total}`,
  totalPoints: (fast: boolean): string => (fast ? "Fast points" : "Charging points"),
  outOfServiceCount: (n: string) => `${n} out of service`,
  likelyFreeNow: "Likely free on arrival",
  likelyFreeIn: (a: Arrival) => `Likely free ${a === 60 ? "in 1 hour" : `in ${a} min`}`,
  chooseArrival: "choose an arrival time",
  stationsAt80: "stations at 80% or more",
  loadingPredictions: "loading predictions",

  // Overview
  bestBetsIn: (a: Arrival) => `Best bets ${a === 60 ? "in 1 hour" : `in ${a} min`}`,
  mostFreeNow: "Most free right now",
  acrossParis: "Across Paris",
  upTo: "up to",
  overviewTip:
    "Search an address or tap a station on the map to see its chargers, how reliable it is and the best times to go.",
  favourites: "Your favourites",
  favouritesNote: "Saved in this browser",
  favouritesHidden: (n: number): string =>
    n === 1 ? "1 favourite is hidden by the filters." : `${n} favourites are hidden by the filters.`,

  // Search
  searchPlaceholder: "Search an address, a place or a station",
  clearSearch: "Clear the search",
  useMyLocation: "Use my location",
  yourLocation: "Your location",
  suggestions: "Suggestions",
  kindStation: "Station",
  kindPlace: "Place",
  searchUnavailable: "Address search is unavailable right now",
  locationFailed: (why: string) => `Could not find you: ${why}`,
  locationDenied: "location permission denied",
  locationUnavailable: "location unavailable",
  locationUnsupported: "location is not available in this browser",

  // Closest stations
  closestStations: "Closest stations",
  closestTo: "Closest stations to",
  closeList: "Close the list",
  chanceIfArriveIn: (a: Arrival) =>
    `Chance of a free charger if you arrive ${a === 60 ? "in 1 hour" : `in ${a} min`}.`,
  freeNow: "Free chargers right now.",
  straightLine: "Straight-line distance.",
  rightHere: "Right here",
  aboutOnFoot: (min: number) => `about ${min} min on foot`,

  // Station panel
  stationDetails: "Station details",
  backTo: (place: string) => `Back to the stations near ${place}`,
  closeDetails: "Close station details",
  addFavourite: "Add to favourites",
  removeFavourite: "Remove from favourites",
  directions: "Directions",
  copyLink: "Copy link",
  linkCopied: "Link copied",
  copyFailed: "Copy failed",
  rightNow: "Right now",
  live: "Live",
  chargers: "Chargers",
  chargerDetailsUnavailable: "Charger details unavailable for this station.",
  maxPower: "Maximum power",
  fastFree: "Fast chargers free",
  none: "None",
  connectors: "Connectors",
  filtersNote:
    "Predictions cover any charger at this station: connector and fast-charger filters apply to the live counts only.",
  availableNow: "Available now",
  ofFree: (total: number) => ` of ${total} free`,
  arrivingLater: "Arriving later? See the prediction for",
  ifYouArrive: (a: Arrival) => `If you arrive ${a === 60 ? "in 1 hour" : `in ${a} min`}`,
  predictionError: (error: string) =>
    `The prediction is unavailable (${error}). The map shows live availability in the meantime.`,
  noPrediction: "No prediction: no charger is working at this station.",
  predictionLabel: "Prediction",
  likelihood: (p: number): string => (p >= 0.8 ? "Very likely" : p >= 0.5 ? "Uncertain" : "Unlikely"),
  chanceOfFree: "chance of a free charger",
  available: "Available",
  charging: "Charging",
  outOfService: "Out of service",
  pointsAtStation: (n: number, fast: boolean) =>
    `${n} ${fast ? "fast points" : "points"} at this station`,
  reliability: "Reliability",
  last7Days: "Last 7 days",
  reliabilityLabel: (r: "reliable" | "sometimes" | "often"): string =>
    r === "reliable" ? "Reliable" : r === "sometimes" ? "Sometimes out of service" : "Often out of service",
  outOfServiceShare: "Out of service",
  ofTheTime: "of the time",

  // Best times chart
  bestTimes: "Best times to charge",
  dayType: "Day type",
  weekdays: "Weekdays",
  weekend: "Weekend",
  bestTimesUnavailable: (error: string) => `Best times unavailable (${error}).`,
  notEnoughData: "Not enough data yet for this day type.",
  chartCaption: "Chance of finding a free charger, by hour",
  chartAria: "Hourly chance of a free charger",
  hourNoData: (h: number) => `${h} h: no data`,
  hourValue: (h: number, v: string) => `${h} h: ${v}`,
  anyTime: "Any time",
  anyTimeText: (v: string) =>
    `About ${v} chance of a free charger at every hour: the time of day makes no real difference here.`,
  bestTime: "Best time",
  busiestTime: "Busiest time",
  nowLine: "The line marks the current hour. ",
  basedOnPast: "Based on past days.",

  // Redesign: network, forecast horizons, filters, tooltips
  liveNetwork: "Live network",
  stationsCount: (n: string): string => `${n} stations`,
  freePointsLabel: "free charging points",
  occupied: "Occupied",
  unavailable: "Unavailable",
  likelyFreeSummary: (n: string, a: Arrival): string =>
    `${n} stations likely to have a free charger ${a === 60 ? "in 1 hour" : `in ${a} min`} (80% or more)`,
  filters: "Filters",
  fastChip: (kw: number): string => `Fast ${kw} kW+`,
  atArrival: "On arrival",
  horizonIn: (h: number): string => (h === 60 ? "in 1 hour" : `in ${h} min`),
  forecastLoading: "Loading forecasts",
  forecastsUnavailable: (error: string): string => `Forecasts unavailable (${error}).`,
  noForecastStation: "No forecast: no charger is working at this station.",
  forecastNote: "Forecasts cover any charger at the station; filters apply to live counts only.",
  showOnMap: "Show on the map",
  nowFree: (free: number, total: number): string => `${free} of ${total} free now`,
  inService: "In service",
  ofTheTimeShort: "of the time",
  tipLive: (free: number, total: number): string => `${free}/${total} free`,
  tipForecast: (v: string): string => `${v} chance on arrival`,
  tipNoForecast: "No forecast",
  // Monitoring page
  monitoring: "Pipeline health",
  monitoringTitle: "Pipeline health",
  backToMap: "Map",
  checkedAt: (time: string): string => `Checked at ${time}, updates every minute`,
  loadingMonitoring: "Loading the pipeline status",
  monitoringError: (e: string) =>
    `The monitoring data could not be loaded (${e}). The API may be waking up after a quiet period: the page tries again every minute.`,
  ago: (minutes: number): string => {
    if (minutes < 1) return "just now";
    if (minutes < 60) return `${Math.round(minutes)} minutes ago`;
    const hours = minutes / 60;
    if (hours < 48) return `${Math.round(hours)} hours ago`;
    return `${Math.round(hours / 24)} days ago`;
  },
  verdictOk: (modelAgo: string, dataAgo: string): string =>
    `Everything is running. The model in use was trained ${modelAgo}, and the newest data arrived ${dataAgo}.`,
  verdictOkShort: "Everything is running.",
  verdictAlert: (n: number, which: string): string =>
    n === 1 ? `One check needs attention: ${which}.` : `${n} checks need attention: ${which}.`,
  checkNames: { model: "the model", data: "the data", live: "the live feed" },
  alerts: {
    no_model: "No forecast model is loaded, so forecasts are switched off.",
    model_stale:
      "Older than 36 hours: a nightly training was probably missed. Check the train job on cron-job.org and in GitHub Actions.",
    data_stale:
      "No new data for more than 2 hours: the collect or load job may be stuck. Check cron-job.org and GitHub Actions.",
    database_down: "The database cannot be reached.",
    live_down: "The live Belib' feed does not answer.",
  },
  checkModel: "Model",
  checkData: "Data",
  checkLive: "Live feed",
  statusOk: "Working",
  statusAlert: "Needs attention",
  modelTrained: (ago: string): string => `Trained ${ago}`,
  modelDataUntil: (date: string): string => `on data up to ${date}`,
  modelLocal: "Using the local model file: no model in the database.",
  dataNewest: (ago: string): string => `Newest data ${ago}`,
  dataRuns: (n: string, expected: string): string => `${n} of ${expected} collector runs in the last 24 hours`,
  dataEvents: (n: string): string => `${n} status changes recorded`,
  noDatabase: "No database connected.",
  lastRunError: "Last run error",
  liveOk: "Answering",
  livePoints: (n: string): string => `${n} charging points in the feed`,
  liveDown: "Not answering",
  qualityHeadline: (pct: string, better: boolean): string =>
    better
      ? `On its latest test days, the model's error was ${pct} lower than the best simple rule.`
      : `On its latest test days, the model's error was ${pct} higher than the best simple rule.`,
  qualityFallback: "Model quality over time",
  qualityExplain:
    "Brier score of each nightly model, measured on recent days it had not seen. Lower is better. The violet band is the gap between the model and the better of the two simple rules: what the model adds.",
  seriesModel: "Model",
  seriesHistory: "Usual-rate rule",
  seriesSame: "Same-as-now rule",
  bandBetter: "What the model adds",
  bandWorse: "Model worse than the rule",
  chartLabel:
    "Line chart of the Brier score of each nightly model and of the two simple rules, with the gap between the model and the best rule shaded",
  notEnoughHistory: "The chart appears after two nightly trainings.",
  selected: "Selected training",
  aucFull: "AUC, full stations",
  tipRows: "Training rows",
  logTitle: "Training log",
  logNote: "Brier score on unseen test days. Gain: how much lower the model's error is than the better rule.",
  colTrained: "Trained",
  colDataUntil: "Data until",
  colModel: "Model",
  colHistory: "Usual rate",
  colSame: "Same as now",
  colGain: "Gain",
  colAuc: "AUC",
  colRows: "Rows",
  colTrees: "Trees",
  showAll: (n: number): string => `Show all ${n} trainings`,
  showFewer: "Show the latest 7",
  toLight: "Switch to light mode",
  toDark: "Switch to dark mode",
};

type Dict = typeof en;

const fr: Dict = {
  pageTitle: "Belib' Forecast : disponibilité des bornes de recharge à Paris",
  langName: "Français",
  switchTo: "Switch to English",

  liveUnavailable: "Données en direct indisponibles",
  liveLoading: "Chargement des données en direct",
  liveUpdated: "Paris, mis à jour à",
  liveRefreshFailed: (error) => `Les données en direct n'ont pas pu être actualisées (${error}).`,
  showingLastData: "Affichage des dernières données reçues.",
  retrying: "Nouvel essai chaque minute.",
  loadingStations: "Chargement des stations",
  noStationFilters: "Aucune station ne correspond à ces filtres.",
  noStationCurrentFilters: "Aucune station ne correspond aux filtres actuels.",
  searchAndDetails: "Recherche et détails",
  showMoreMap: "Voir plus de carte",
  showDetails: "Voir les détails",

  arrivalLabel: (a) => (a === 0 ? "Maintenant" : a === 60 ? "+1 h" : `+${a} min`), // short: French labels are longer
  arrivalShort: (a) => (a === 0 ? "Maintenant" : a === 60 ? "1 h" : `${a} min`),
  arriving: "Arrivée",
  arrivalAndFilters: "Heure d'arrivée et filtres",
  showingLive: "Affichage de la",
  liveAvailability: "disponibilité en direct",
  predictionUnavailable: "Prévision indisponible",
  showingLiveInstead: ", affichage de la disponibilité en direct",
  loadingPrediction: "Chargement de la prévision",
  showingThe: "Affichage de la",
  prediction: "prévision",
  updated: "mise à jour à",

  connector: "Prise",
  anyConnector: "Toutes",
  connectorName: (c) => (c === "Domestic" ? "Domestique" : c),
  fastOnly: (kw) => `Rapides (${kw} kW+)`,
  updating: "Mise à jour",
  mapLegend: "Légende de la carte",
  legendChance: "Chance de trouver une borne libre",
  legendLive: "État en direct",
  legend80: "80 % ou plus",
  legend50: "50 à 80 %",
  legendUnder50: "Moins de 50 %",
  legendNoPrediction: "Pas de prévision",
  legendFree: "Une borne est libre",
  legendBusy: "Toutes les bornes occupées",
  legendOut: "Hors service",

  keyFigures: "Chiffres clés",
  stationsLabel: "Stations de recharge",
  inParis: "à Paris",
  availablePoints: (fast) => (fast ? "Bornes rapides libres" : "Bornes libres"),
  ofTotal: (total) => `sur ${total}`,
  totalPoints: (fast) => (fast ? "Bornes rapides" : "Points de recharge"),
  outOfServiceCount: (n) => `${n} hors service`,
  likelyFreeNow: "Libres à l'arrivée",
  likelyFreeIn: (a) => `Libres ${a === 60 ? "dans 1 h" : `dans ${a} min`}`,
  chooseArrival: "choisissez une heure d'arrivée",
  stationsAt80: "stations à 80 % ou plus",
  loadingPredictions: "chargement des prévisions",

  bestBetsIn: (a) => `Meilleures options ${a === 60 ? "dans 1 h" : `dans ${a} min`}`,
  mostFreeNow: "Les plus libres en ce moment",
  acrossParis: "Dans tout Paris",
  upTo: "jusqu'à",
  overviewTip:
    "Cherchez une adresse ou touchez une station sur la carte pour voir ses bornes, sa fiabilité et les meilleurs moments pour y aller.",
  favourites: "Vos favoris",
  favouritesNote: "Enregistrés dans ce navigateur",
  favouritesHidden: (n) =>
    n === 1 ? "1 favori est masqué par les filtres." : `${n} favoris sont masqués par les filtres.`,

  searchPlaceholder: "Chercher une adresse, un lieu ou une station",
  clearSearch: "Effacer la recherche",
  useMyLocation: "Utiliser ma position",
  yourLocation: "Votre position",
  suggestions: "Suggestions",
  kindStation: "Station",
  kindPlace: "Lieu",
  searchUnavailable: "La recherche d'adresse est indisponible pour le moment",
  locationFailed: (why) => `Impossible de vous localiser : ${why}`,
  locationDenied: "autorisation de localisation refusée",
  locationUnavailable: "position indisponible",
  locationUnsupported: "la localisation n'est pas disponible dans ce navigateur",

  closestStations: "Stations les plus proches",
  closestTo: "Stations les plus proches de",
  closeList: "Fermer la liste",
  chanceIfArriveIn: (a) =>
    `Chance de trouver une borne libre si vous arrivez ${a === 60 ? "dans 1 h" : `dans ${a} min`}.`,
  freeNow: "Bornes libres en ce moment.",
  straightLine: "Distance à vol d'oiseau.",
  rightHere: "Ici même",
  aboutOnFoot: (min) => `environ ${min} min à pied`,

  stationDetails: "Détails de la station",
  backTo: (place) => `Retour aux stations proches de ${place}`,
  closeDetails: "Fermer les détails de la station",
  addFavourite: "Ajouter aux favoris",
  removeFavourite: "Retirer des favoris",
  directions: "Itinéraire",
  copyLink: "Copier le lien",
  linkCopied: "Lien copié",
  copyFailed: "Copie impossible",
  rightNow: "En ce moment",
  live: "En direct",
  chargers: "Bornes",
  chargerDetailsUnavailable: "Détails des bornes indisponibles pour cette station.",
  maxPower: "Puissance maximale",
  fastFree: "Bornes rapides libres",
  none: "Aucune",
  connectors: "Prises",
  filtersNote:
    "Les prévisions portent sur toutes les bornes de la station : les filtres de prise et de bornes rapides ne s'appliquent qu'aux chiffres en direct.",
  availableNow: "Libres maintenant",
  ofFree: (total) => ` sur ${total} libres`,
  arrivingLater: "Vous arrivez plus tard ? Voir la prévision à",
  ifYouArrive: (a) => `Si vous arrivez ${a === 60 ? "dans 1 h" : `dans ${a} min`}`,
  predictionError: (error) =>
    `La prévision est indisponible (${error}). La carte affiche la disponibilité en direct en attendant.`,
  noPrediction: "Pas de prévision : aucune borne ne fonctionne dans cette station.",
  predictionLabel: "Prévision",
  likelihood: (p) => (p >= 0.8 ? "Très probable" : p >= 0.5 ? "Incertain" : "Peu probable"),
  chanceOfFree: "de chance de trouver une borne libre",
  available: "Libres",
  charging: "En charge",
  outOfService: "Hors service",
  pointsAtStation: (n, fast) => `${n} ${fast ? "bornes rapides" : "bornes"} dans cette station`,
  reliability: "Fiabilité",
  last7Days: "7 derniers jours",
  reliabilityLabel: (r) =>
    r === "reliable" ? "Fiable" : r === "sometimes" ? "Parfois hors service" : "Souvent hors service",
  outOfServiceShare: "Hors service",
  ofTheTime: "du temps",

  bestTimes: "Meilleurs moments pour recharger",
  dayType: "Type de jour",
  weekdays: "Semaine",
  weekend: "Week-end",
  bestTimesUnavailable: (error) => `Meilleurs moments indisponibles (${error}).`,
  notEnoughData: "Pas encore assez de données pour ce type de jour.",
  chartCaption: "Chance de trouver une borne libre, par heure",
  chartAria: "Chance par heure de trouver une borne libre",
  hourNoData: (h) => `${h} h : pas de données`,
  hourValue: (h, v) => `${h} h : ${v}`,
  anyTime: "À toute heure",
  anyTimeText: (v) =>
    `Environ ${v} de chance de trouver une borne libre à chaque heure : l'heure ne change pas grand-chose ici.`,
  bestTime: "Meilleur moment",
  busiestTime: "Moment le plus chargé",
  nowLine: "La ligne marque l'heure actuelle. ",
  basedOnPast: "Calculé sur les jours passés.",

  liveNetwork: "Réseau en direct",
  stationsCount: (n) => `${n} stations`,
  freePointsLabel: "bornes libres",
  occupied: "Occupées",
  unavailable: "Indisponibles",
  likelyFreeSummary: (n, a) =>
    `${n} stations auront probablement une borne libre ${a === 60 ? "dans 1 h" : `dans ${a} min`} (80 % ou plus)`,
  filters: "Filtres",
  fastChip: (kw) => `Rapides ${kw} kW+`,
  atArrival: "À votre arrivée",
  horizonIn: (h) => (h === 60 ? "dans 1 h" : `dans ${h} min`),
  forecastLoading: "Chargement des prévisions",
  forecastsUnavailable: (error) => `Prévisions indisponibles (${error}).`,
  noForecastStation: "Pas de prévision : aucune borne ne fonctionne dans cette station.",
  forecastNote: "Les prévisions portent sur toutes les bornes de la station ; les filtres ne s'appliquent qu'aux chiffres en direct.",
  showOnMap: "Voir sur la carte",
  nowFree: (free, total) => `${free} sur ${total} libres maintenant`,
  inService: "En service",
  ofTheTimeShort: "du temps",
  tipLive: (free, total) => `${free}/${total} libres`,
  tipForecast: (v) => `${v} de chance à l'arrivée`,
  tipNoForecast: "Pas de prévision",
  // Monitoring page
  monitoring: "État du pipeline",
  monitoringTitle: "État du pipeline",
  backToMap: "Carte",
  checkedAt: (time) => `Vérifié à ${time}, mis à jour chaque minute`,
  loadingMonitoring: "Chargement de l'état du pipeline",
  monitoringError: (e) =>
    `Les données de surveillance n'ont pas pu être chargées (${e}). L'API se réveille peut-être après une période calme : la page réessaie chaque minute.`,
  ago: (minutes) => {
    if (minutes < 1) return "à l'instant";
    if (minutes < 60) return `il y a ${Math.round(minutes)} minutes`;
    const hours = minutes / 60;
    if (hours < 48) return `il y a ${Math.round(hours)} heures`;
    return `il y a ${Math.round(hours / 24)} jours`;
  },
  verdictOk: (modelAgo, dataAgo) =>
    `Tout fonctionne. Le modèle utilisé a été entraîné ${modelAgo}, et les données les plus récentes sont arrivées ${dataAgo}.`,
  verdictOkShort: "Tout fonctionne.",
  verdictAlert: (n, which) =>
    n === 1 ? `Un contrôle demande votre attention : ${which}.` : `${n} contrôles demandent votre attention : ${which}.`,
  checkNames: { model: "le modèle", data: "les données", live: "le flux en direct" },
  alerts: {
    no_model: "Aucun modèle de prévision n'est chargé : les prévisions sont désactivées.",
    model_stale:
      "Plus de 36 heures : un entraînement nocturne a sans doute été manqué. Vérifiez la tâche train sur cron-job.org et dans GitHub Actions.",
    data_stale:
      "Aucune nouvelle donnée depuis plus de 2 heures : la collecte ou le chargement est peut-être bloqué. Vérifiez cron-job.org et GitHub Actions.",
    database_down: "La base de données est injoignable.",
    live_down: "Le flux Belib' en direct ne répond pas.",
  },
  checkModel: "Modèle",
  checkData: "Données",
  checkLive: "Flux en direct",
  statusOk: "Fonctionne",
  statusAlert: "À vérifier",
  modelTrained: (ago) => `Entraîné ${ago}`,
  modelDataUntil: (date) => `sur des données jusqu'au ${date}`,
  modelLocal: "Fichier de modèle local utilisé : aucun modèle en base.",
  dataNewest: (ago) => `Données les plus récentes ${ago}`,
  dataRuns: (n, expected) => `${n} passages du collecteur sur ${expected} prévus en 24 heures`,
  dataEvents: (n) => `${n} changements de statut enregistrés`,
  noDatabase: "Aucune base de données connectée.",
  lastRunError: "Erreur du dernier passage",
  liveOk: "Répond",
  livePoints: (n) => `${n} points de charge dans le flux`,
  liveDown: "Ne répond pas",
  qualityHeadline: (pct, better) =>
    better
      ? `Sur ses derniers jours de test, l'erreur du modèle était inférieure de ${pct} à celle de la meilleure règle simple.`
      : `Sur ses derniers jours de test, l'erreur du modèle était supérieure de ${pct} à celle de la meilleure règle simple.`,
  qualityFallback: "Qualité du modèle dans le temps",
  qualityExplain:
    "Score de Brier de chaque modèle nocturne, mesuré sur des jours récents qu'il n'avait pas vus. Plus bas = mieux. La bande violette est l'écart entre le modèle et la meilleure des deux règles simples : ce que le modèle apporte.",
  seriesModel: "Modèle",
  seriesHistory: "Règle du taux habituel",
  seriesSame: "Règle « comme maintenant »",
  bandBetter: "Ce que le modèle apporte",
  bandWorse: "Modèle moins bon que la règle",
  chartLabel:
    "Courbe du score de Brier de chaque modèle nocturne et des deux règles simples, avec l'écart entre le modèle et la meilleure règle en couleur",
  notEnoughHistory: "Le graphique apparaît après deux entraînements nocturnes.",
  selected: "Entraînement sélectionné",
  aucFull: "AUC, stations pleines",
  tipRows: "Lignes d'entraînement",
  logTitle: "Journal des entraînements",
  logNote: "Score de Brier sur des jours de test inédits. Gain : de combien l'erreur du modèle est plus basse que celle de la meilleure règle.",
  colTrained: "Entraîné",
  colDataUntil: "Données jusqu'au",
  colModel: "Modèle",
  colHistory: "Taux habituel",
  colSame: "Comme maintenant",
  colGain: "Gain",
  colAuc: "AUC",
  colRows: "Lignes",
  colTrees: "Arbres",
  showAll: (n) => `Afficher les ${n} entraînements`,
  showFewer: "Afficher les 7 derniers",
  toLight: "Passer en mode clair",
  toDark: "Passer en mode sombre",
};

const DICTS: Record<Lang, Dict> = { en, fr };
const STORAGE_KEY = "belib-lang";

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "fr" || saved === "en") return saved;
  } catch {
    // storage blocked: fall back to the browser's language
  }
  return navigator.language.toLowerCase().startsWith("fr") ? "fr" : "en";
}

type LangContext = { lang: Lang; setLang: (l: Lang) => void; t: Dict };
const Ctx = createContext<LangContext | null>(null);

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(initialLang);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = DICTS[lang].pageTitle;
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // not saved: the choice still applies to this visit
    }
  }, [lang]);

  return <Ctx.Provider value={{ lang, setLang, t: DICTS[lang] }}>{children}</Ctx.Provider>;
}

export function useLang(): LangContext {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useLang must be used inside LangProvider");
  return ctx;
}

// Percentages and numbers in the current language ("84 %" in French, "84%" in English)
export function formatPct(p: number, lang: Lang): string {
  const n = Math.round(p * 100);
  return lang === "fr" ? `${n}\u00a0%` : `${n}%`;
}

export function formatNumber(n: number, lang: Lang): string {
  return n.toLocaleString(lang === "fr" ? "fr-FR" : "en");
}
