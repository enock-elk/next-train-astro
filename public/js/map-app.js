/**
 * Interactive Leaflet map (ported from SPA map.html)
 * Expects window.ROUTES, window.DYNAMIC_BASE_URL, window.PIPELINE_SOURCES, window.REGIONS
 */
        // 🛡️ GUARDIAN PHASE 3: RESTORED STATION COORDINATES DICTIONARY
        const STATION_COORDINATES = {
            // --- GAUTENG ---
            "PRETORIA": [-25.75864361043285, 28.189866445989118],
            "CAPITAL PARK": [-25.71861021137544, 28.199638809110184],
            "GEZINA": [-25.72149393871516, 28.205461660683653],
            "DEERNESS": [-25.720427758066748, 28.215590710959766],
            "VILLIERIA": [-25.71978884760139, 28.228856837877064],
            "PIERNEEFSRUS": [-25.719666309748767, 28.239301131411885],
            "QUEENSWOOD": [-25.721853760563217, 28.25178790666072],
            "MEARS STREET": [-25.759836388884576, 28.201559350093763],
            "DEVENISH STREET": [-25.760571651064055, 28.209966455924803],
            "WALKER STREET": [-25.76012800529803, 28.213499980098053],
            "LOFTUS VERSFELD PARK": [-25.754940155678536, 28.22535667426071],
            "RISSIK": [-25.749263370927064, 28.232274866782785],
            "HARTBEESSPRUIT": [-25.746516, 28.241152],
            "KOEDOESPOORT": [-25.72608149772232, 28.27872645216183], 
            "SILVERTON": [-25.727388634278455, 28.29699912151972],
            "WALTLOO": [-25.716964535181983, 28.32134413848142],
            "DENNEBOOM": [-25.719077472725353, 28.336637070658863],
            "EERSTE FABRIEKE": [-25.7221815801619, 28.359894081240192],
            "MAMELODI GARDENS": [-25.727137148700365, 28.38522516947939],
            "GREENVIEW": [-25.73018814715231, 28.40503024599571],
            "PIENAARSPOORT": [-25.734672061252613, 28.426968817228143],
            "PRETORIA-B": [-25.756676856613193, 28.185038595618654],
            "PRETORIA WES": [-25.75612607001734, 28.167454033423436],
            "HERCULES": [-25.724426332570793, 28.16740145328856],
            "DASPOORT": [-25.71389154994833, 28.16610216678128],
            "MOUNTAIN VIEW": [-25.701154966265122, 28.1710407244521],
            "WONDERBOOM": [-25.679398283013505, 28.182541636641577],
            "PRETORIA-N": [-25.672156912459837, 28.181972182122085],
            "WOLMERTON": [-25.656754583256834, 28.166308537943245],
            "WINTERSNEST": [-25.646665143468105, 28.128664081235527],
            "AKASIABOOM": [-25.62343788217021, 28.107351095613126],
            "KOPANONG": [-25.581315356478292, 28.0903223133063],
            "SOSHANGUVE": [-25.520916877100483, 28.082831418476943],
            "MABOPANE": [-25.495963167301053, 28.089659387779985],
            "ROSSLYN": [-25.637700722357806, 28.094920182723996],
            "GA-RANKUWA": [-25.619463521827942, 27.991787773598496],
            "TAILLARDSHOOP": [-25.617806769500547, 27.972401220150644],
            "DE WILDT": [-25.624641315648187, 27.944111334913465],
            "MITCHELLSTRAAT": [-25.75622307580123, 28.162751428886452],
            "SCHUTTESTRAAT": [-25.750415, 28.159815],
            "KALAFONG": [-25.760158250653994, 28.088193742988445],
            "ATTERIDGEVILLE": [-25.76284784698717, 28.07501926678321],
            "SAULSVILLE": [-25.76414387754825, 28.06212905285695],
            "FONTEINE": [-25.783934589307606, 28.193278224251035],
            "KLOOFSIG": [-25.81354583485274, 28.201211703182715],
            "SPORTPARK": [-25.82467276464524, 28.20570286536511],
            "CENTURION": [-25.83486600288455, 28.210815277978245],
            "IRENE": [-25.875543329741795, 28.22408282846379],
            "PINEDENE": [-25.913782, 28.228801],
            "OLIFANTSFONTEIN": [-25.964142125962706, 28.2355174075199],
            "OAKMOOR": [-26.00579639391282, 28.248566233475742],
            "KAALFONTEIN": [-26.03555593578171, 28.25416120912308],
            "BIRCHLEIGH": [-26.066977064619714, 28.234569695631336],
            "VAN RIEBEECKPARK": [-26.08799580477522, 28.221739995632177],
            "KEMPTON PARK": [-26.10627314041378, 28.22733384351009],
            "RHODESFIELD": [-26.126491398917288, 28.22477839248156],
            "ISANDO": [-26.135629334887778, 28.221811980118165],
            "ELANDSFONTEIN": [-26.16670702075184, 28.20530291097802],
            "RAVENSKLIP": [-26.180916686844835, 28.19981212632109],
            "KNIGHTS": [-26.19566598383361, 28.196166697507],
            "GERMISTON": [-26.209629310943757, 28.16775038029468],
            "TEMBISA": [-26.009687133196852, 28.231477162611803],
            "LIMINDLELA": [-26.011188907434516, 28.214689000778122],
            "LERALLA": [-26.02917658612082, 28.196411826993103],
            "ELSBURG": [-26.242074536681013, 28.193485066234086],
            "KATLEHONG": [-26.307539143135436, 28.161448064536795],
            "LINDELA": [-26.326156380004434, 28.158191665672334],
            "PILOT": [-26.340713981819974, 28.152496274644147],
            "KWESINE": [-26.365394305815887, 28.152781379926747],
            "PRESIDENT": [-26.211589161672503, 28.159915894140354],
            "DRIEHOEK": [-26.21349039399697, 28.14960493666655],
            "GELDENHUIS": [-26.20778570409101, 28.132917922623346],
            "CLEVELAND": [-26.20833436358959, 28.11835882447283],
            "TOORONGA": [-26.203940084237757, 28.110387300000003],
            "DENVER": [-26.20565353546564, 28.09711574417819],
            "GEORGE GOCH": [-26.207362180909303, 28.08040019563714],
            "JEPPE": [-26.203925808444886, 28.06346159144729],
            "ELLIS PARK": [-26.198718312467125, 28.059031479241852],
            "DOORNFONTEIN": [-26.19692478075003, 28.054170880294237],
            "JOHANNESBURG": [-26.197647593316965, 28.04233618836466],
            "BRAAMFONTEIN": [-26.19785038795819, 28.022075850924722],
            "MAYFAIR": [-26.204357573800028, 28.014409877846887],
            "GROSVENOR": [-26.202962977069127, 28.00593136680137],
            "LANGLAAGTE": [-26.201719229862785, 27.990539266801267],
            // SPA map-data.js GP stations still referenced by route polylines
            "CROESUS": [-26.201595050664512, 27.97172133796557],
            "MLAMLANKUNZI": [-26.22594835366509, 27.928217035582186],
            "ORLANDO": [-26.237577526260885, 27.91727947272508],
            "NANCEFIELD": [-26.25168123666912, 27.906423465881122],
            "KLIPTOWN": [-26.272809958189928, 27.887633494308975],
            "TSHIAWELO": [-26.288947777153577, 27.87068768853021],
            "MIDWAY": [-26.292695060119772, 27.851230923913732],
            "LENZ": [-26.319519733948702, 27.82296719973482],
            "MARAISBURG": [-26.179451103586576, 27.939930801976423],
            "UNIFIED": [-26.17934640087511, 27.926554891892838],
            "FLORIDA": [-26.176752716611063, 27.91426358618772],
            "HAMBERG": [-26.16761329423407, 27.89363955466481],
            "GEORGINIA": [-26.164695347837018, 27.87995514003489],
            "ROODEPOORT": [-26.159057627819767, 27.869960853694568],
            "HORISON": [-26.146612509666905, 27.86374942964767],
            "PRINCESS": [-26.132583466401883, 27.853421824034942],
            "WITPOORTJIE": [-26.126711162132259, 27.830401030605525],
            "LUIPAARDSVLEI": [-26.119650, 27.811365],
            "KRUGERSDORP": [-26.108673106302327, 27.77054582194475],
            "WESRAND": [-26.111842932573754, 27.748279009896308],
            "MILLSITE": [-26.128472634725075, 27.738984350810526],
            "ROBINSON": [-26.15772328478757, 27.715139426035496],
            "HOMELAKE": [-26.16792472543254, 27.707411915946505],
            "RANDFONTEIN": [-26.18172322656187, 27.69778245070208],
            "NEW CANADA": [-26.214411850342184, 27.94240072447306],
            "LONGDALE": [-26.198503123750555, 27.962929509129903],
            "MZIMHLOPE": [-26.223861505533936, 27.921532143394266],
            "PHOMOLONG": [-26.226703184419414, 27.90867427408623],
            "PHEFENI": [-26.235333111848036, 27.90499985809428],
            "DUBE": [-26.232994816765324, 27.89235589471589],
            "IKWEZI": [-26.23066586388434, 27.87708944718947],
            "INHLAZANE": [-26.249713244610206, 27.863467738215245],
            "MERAFE": [-26.26213048623854, 27.84657941488496],
            "NALEDI": [-26.257998333942396, 27.822761926970013],
            "BELLE-OMBRE": [-25.73740468957095, 28.178914335051033],
            
            // --- WESTERN CAPE ---
            "BELLVILLE": [-33.906263, 18.626621],
            "SAREPTA": [-33.926555, 18.661143],
            "PENTECH": [-33.934680, 18.646053],
            "UNIBELL": [-33.936863, 18.628117],
            "BELHAR": [-33.939597, 18.608944],
            "LAVISTOWN": [-33.943269, 18.583722],
            "CHRIS HANI": [-34.054706, 18.710707],
            "KUYASA": [-34.054899, 18.692323],
            "KHAYELITSHA": [-34.047943, 18.670737],
            "NONKQUBELA": [-34.026817, 18.663190],
            "NOLUNGILE": [-34.016811, 18.649023],
            "MANDALAY": [-34.019015, 18.624391],
            "STOCK ROAD": [-34.014122, 18.606174],
            "KAPTEINSKLIP": [-34.067558, 18.620534],
            "MITCHELL'S PLAIN": [-34.050461, 18.619222],
            "LENTEGEUR": [-34.034189, 18.611322],
            "PHILIPPI": [-34.013288, 18.584421],
            "NYANGA": [-33.992713, 18.559776],
            "BONTEHEUWEL": [-33.941850, 18.549579],
            "LANGA": [-33.938934, 18.529744],
            "MUTUAL": [-33.922093, 18.511988],
            "YSTERPLAAT": [-33.919902, 18.476775],
            "ESPLANADE": [-33.923640, 18.446037],
            "PINELANDS": [-33.939644, 18.490635],
            "NDABENI": [-33.928548, 18.495159],
            "MAITLAND": [-33.924651, 18.487001],
            "KOEBERG RD": [-33.925709, 18.478877],
            "SALT RIVER": [-33.927545, 18.464689],
            "WOODSTOCK": [-33.925058, 18.446139],
            "CAPE TOWN": [-33.923631, 18.427186],
            "NETREG": [-33.952666, 18.563566],
            "HEIDEVELD": [-33.969594, 18.561877],
            
            // GUARDIAN: Western Cape Expansion 
            "RETREAT": [-34.059732, 18.463112],
            "HEATHFIELD": [-34.045911, 18.465287],
            "SOUTHFIELD": [-34.032856, 18.481922],
            "OTTERY": [-34.013382, 18.495063],
            "WETTON": [-34.001981, 18.501121],
            "LANSDOWNE": [-33.987612, 18.503827],
            "CRAWFORD": [-33.976372, 18.501211],
            "ATHLONE": [-33.96328, 18.50085],
            "HAZENDAL": [-33.953130, 18.502452],
            "KENTEMADE": [-33.913554, 18.497316],
            "CENTURY CITY": [-33.901117, 18.511648],
            "AKASIA PARK": [-33.894831, 18.528667],
            "MONTE VISTA": [-33.891667, 18.549616],
            "DE GRENDEL": [-33.893493, 18.578750],
            "AVONDALE": [-33.897780, 18.592875],
            "OOSTERZEE": [-33.900001, 18.607403],
            "STIKLAND": [-33.904770, 18.656536],
            "BRACKENFELL": [-33.880927, 18.688698],
            "EIKENFONTEIN": [-33.857150, 18.711159],
            "KRAAIFONTEIN": [-33.846888, 18.724424],
            "FISANTKRAAL": [-33.786264, 18.711699],
            "MELLISH": [-33.762434, 18.717704],
            "MIKPUNT": [-33.723878, 18.707949],
            "KLIPHEUWEL": [-33.699155, 18.700347],
            "WINTERVOGEL": [-33.629563, 18.669953],
            "WINTEVOGEL": [-33.629563, 18.669953], 
            "KALBASKRAAL": [-33.572554, 18.647601],
            "ABBOTSDALE": [-33.492604, 18.681903],
            "MALMESBURY": [-33.467954, 18.722366],

            // --- KWAZULU-NATAL ---
            "DURBAN YARD": [-29.839174, 31.024453],
            "DURBAN": [-29.844818, 31.022411],
            "BEREA ROAD": [-29.857146, 31.012251],
            "DALBRIDGE": [-29.868007, 31.006317],
            "CONGELLA": [-29.877804, 30.996696],
            "UMBILO": [-29.890408, 30.984596],
            "ROSSBURGH": [-29.899434, 30.980499],
            "CLAIRWOOD": [-29.915127, 30.977414],
            "MONTCLAIR": [-29.911973, 30.974899],
            "MEREBANK": [-29.943867, 30.958701],
            "REUNION": [-29.963225, 30.941094],
            "ZWELETHU": [-29.963504, 30.916932],
            "KWAMNYANDU": [-29.972439, 30.904182],
            "LINDOKUHLE": [-29.959340, 30.888758],
            "UMLAZI": [-29.953969, 30.866029],
            
            // KZN Expansion (North, South, Inland, Pinetown)
            "BRIDGE CITY": [-29.726914, 30.986441],
            "KWAMASHU": [-29.750076, 30.973638],
            "TEMBALIHLE": [-29.742326, 30.993270],
            "DUFF'S ROAD": [-29.743381, 31.004387],
            "EFFINGHAM": [-29.771485, 31.002468], 
            "KENVILLE": [-29.792234, 31.001315],
            "TEMPLE": [-29.803794, 31.005942],
            "AVOCA": [-29.760772, 31.021557],
            "RED HILL": [-29.778811, 31.022787],
            "GREENWOOD PARK": [-29.788863, 31.019987],
            "BRIARDENE": [-29.796700, 31.014188],
            "UMGENI": [-29.816806, 31.027420],
            "MOSES MABHIDA": [-29.828174, 31.031642],
            "WINKLESPRUIT": [-30.098583, 30.856762],
            "WARNER BEACH": [-30.083787, 30.867315],
            "DOONSIDE": [-30.071303, 30.873493],
            "AMANZIMTOTI": [-30.056679, 30.883188], 
            "PAHLA": [-30.041351, 30.889134],
            "UMBOGINTWINI": [-30.022514, 30.907357],
            "ISIPINGO": [-29.984081, 30.928631],
            "PELGRIM": [-29.974124, 30.933854],
            "CATO RIDGE": [-29.731996, 30.587660],
            "GEORGEDALE": [-29.780363, 30.612546],
            "KWATANDAZA": [-29.795700, 30.621560],
            "HAMMARSDALE": [-29.801105, 30.657429],
            "CLIFFDALE": [-29.791431, 30.681116],
            "NSHONGWENI": [-29.834422, 30.702781],
            "DELVILLE WOOD": [-29.839382, 30.712141],
            "KWANDENGEZI": [-29.834233, 30.736058],
            "DASSENHOEK": [-29.838564, 30.775784],
            "SITUNDU HILLS": [-29.854448, 30.790564],
            "THORNWOOD": [-29.856675, 30.790838],
            "MARIANNHILL": [-29.862478, 30.808716],
            "KLAARWATER": [-29.862151, 30.859345],
            "SHALLCROSS": [-29.890318, 30.899151],
            "BURLINGTON": [-29.890280, 30.899155],
            "CAVENDISH": [-29.896439, 30.913067],
            "MOUNT VERNON": [-29.900977, 30.933294],
            "PINETOWN": [-29.817914, 30.857940],
            "SARNIA": [-29.830424, 30.876694],
            "GLEN PARK": [-29.842851, 30.879913],
            "MOSELEY": [-29.850893, 30.883451],
            "NORTHDENE": [-29.863632, 30.885899],
            "ESCOMBE": [-29.873108, 30.900871],
            "MALVERN": [-29.879555, 30.919593],
            "POET'S CORNER": [-29.879624, 30.931123], 
            "BELLAIR": [-29.889679, 30.953949], 
            "SEA VIEW": [-29.902065, 30.961951],
            "HAVENSIDE": [-29.926302426956735, 30.937562200751156],
            "BAYVIEW": [-29.915492485588356, 30.918491645667224],
            "WESTCLIFF": [-29.90911584089301, 30.902484294984493],
            "CHATSGLEN": [-29.90702562701478, 30.88513415841232],
            "CROSSMOOR": [-29.898514072933363, 30.861925638560148],

            // --- EASTERN CAPE ---
            "EAST LONDON": [-33.016726, 27.907383],
            "SOUTHERNWOOD": [-33.009440, 27.903611],
            "PANMURE": [-32.998249, 27.890089],
            "CHISELHURST": [-32.986610, 27.894308],
            "VINCENT": [-32.978699, 27.898983],
            "CAMBRIDGE": [-32.972495, 27.891111],
            "HIGHGATE": [-32.971087, 27.876836],
            "HORSESHOE": [-32.966563, 27.841427],
            "DAWN": [-32.964754, 27.833460],
            "WILSONIA": [-32.966970, 27.821683],
            "ARNOLDTON": [-32.964989, 27.803070],
            "MTSOTSO": [-32.947780, 27.786397],
            "MDANTSANE": [-32.930547, 27.784716],
            "MOUNT RUTH": [-32.922115, 27.758430],
            "EGERTON": [-32.920332, 27.725769],
            "FORT JACKSON": [-32.920712, 27.699508],
            "LONETREE": [-32.898053, 27.643079],
            "BERLIN": [-32.881959, 27.583001]
        };

        // 🛡️ GUARDIAN PHASE 3: STATIC PATH DEFINITIONS
        // Bypasses empty or missing DB coordinate columns to draw lines flawlessly offline
        const STATIC_ROUTE_PATHS = {
            'pta-pien': ["PRETORIA", "MEARS STREET", "DEVENISH STREET", "WALKER STREET", "LOFTUS VERSFELD PARK", "RISSIK", "HARTBEESSPRUIT", "KOEDOESPOORT", "SILVERTON", "WALTLOO", "DENNEBOOM", "EERSTE FABRIEKE", "MAMELODI GARDENS", "GREENVIEW", "PIENAARSPOORT"],
            'pta-mabopane': ["PRETORIA", "PRETORIA-B", "PRETORIA WES", "HERCULES", "DASPOORT", "MOUNTAIN VIEW", "WONDERBOOM", "PRETORIA-N", "WOLMERTON", "WINTERSNEST", "AKASIABOOM", "KOPANONG", "SOSHANGUVE", "MABOPANE"],
            'mab-belle': ["MABOPANE", "SOSHANGUVE", "KOPANONG", "AKASIABOOM", "WINTERSNEST", "WOLMERTON", "PRETORIA-N", "WONDERBOOM", "MOUNTAIN VIEW", "DASPOORT", "HERCULES", "BELLE-OMBRE"],
            'pta-dewildt': ["PRETORIA", "PRETORIA-B", "PRETORIA WES", "HERCULES", "DASPOORT", "MOUNTAIN VIEW", "WONDERBOOM", "PRETORIA-N", "WOLMERTON", "WINTERSNEST", "ROSSLYN", "GA-RANKUWA", "TAILLARDSHOOP", "DE WILDT"],
            'herc-koed': ["HERCULES", "CAPITAL PARK", "GEZINA", "DEERNESS", "VILLIERIA", "PIERNEEFSRUS", "QUEENSWOOD", "KOEDOESPOORT"],
            'pta-saul': ["PRETORIA", "PRETORIA WES", "MITCHELLSTRAAT", "KALAFONG", "ATTERIDGEVILLE", "SAULSVILLE"],
            'pta-kempton': ["PRETORIA", "FONTEINE", "KLOOFSIG", "SPORTPARK", "CENTURION", "IRENE", "PINEDENE", "OLIFANTSFONTEIN", "OAKMOOR", "KAALFONTEIN", "BIRCHLEIGH", "VAN RIEBEECKPARK", "KEMPTON PARK"],
            // Pretoria ↔ Irene (subset of Kempton corridor) — needed for OSM track bake + map draw
            'pta-irene': ["PRETORIA", "FONTEINE", "KLOOFSIG", "SPORTPARK", "CENTURION", "IRENE"],
            'germ-leralla': ["GERMISTON", "KNIGHTS", "RAVENSKLIP", "ELANDSFONTEIN", "ISANDO", "RHODESFIELD", "KEMPTON PARK", "VAN RIEBEECKPARK", "BIRCHLEIGH", "KAALFONTEIN", "TEMBISA", "LIMINDLELA", "LERALLA"],
            'germ-kwesine': ["GERMISTON", "ELSBURG", "KATLEHONG", "LINDELA", "PILOT", "KWESINE"],
            'jhb-germiston': ["JOHANNESBURG", "DOORNFONTEIN", "ELLIS PARK", "JEPPE", "GEORGE GOCH", "DENVER", "TOORONGA", "CLEVELAND", "GELDENHUIS", "DRIEHOEK", "PRESIDENT", "GERMISTON"],
            'jhb-rand': ["JOHANNESBURG", "BRAAMFONTEIN", "MAYFAIR", "GROSVENOR", "LANGLAAGTE", "MARAISBURG", "UNIFIED", "FLORIDA", "HAMBERG", "GEORGINIA", "ROODEPOORT", "HORISON", "PRINCESS", "WITPOORTJIE", "LUIPAARDSVLEI", "KRUGERSDORP", "WESRAND", "MILLSITE", "ROBINSON", "HOMELAKE", "RANDFONTEIN"],
            'jhb-soweto': ["JOHANNESBURG", "BRAAMFONTEIN", "MAYFAIR", "GROSVENOR", "LANGLAAGTE", "LONGDALE", "NEW CANADA", "MZIMHLOPE", "PHOMOLONG", "PHEFENI", "DUBE", "IKWEZI", "INHLAZANE", "MERAFE", "NALEDI"],
            'jhb-midway': ["JOHANNESBURG", "BRAAMFONTEIN", "MAYFAIR", "GROSVENOR", "LANGLAAGTE", "CROESUS", "LONGDALE", "NEW CANADA", "MLAMLANKUNZI", "ORLANDO", "NANCEFIELD", "KLIPTOWN", "TSHIAWELO", "MIDWAY", "LENZ"],
            
            // --- WESTERN CAPE (GUARDIAN CORRECTED PATHS) ---
            // Mainline: Cape Town → Koeberg Rd → Maitland → Mutual, then split.
            'ct-chrishani': ["CAPE TOWN", "WOODSTOCK", "SALT RIVER", "KOEBERG RD", "MAITLAND", "MUTUAL", "LANGA", "BONTEHEUWEL", "NETREG", "HEIDEVELD", "NYANGA", "PHILIPPI", "STOCK ROAD", "MANDALAY", "NOLUNGILE", "NONKQUBELA", "KHAYELITSHA", "KUYASA", "CHRIS HANI"],
            'ct-kapteinsklip': ["CAPE TOWN", "WOODSTOCK", "SALT RIVER", "KOEBERG RD", "MAITLAND", "MUTUAL", "LANGA", "BONTEHEUWEL", "NETREG", "HEIDEVELD", "NYANGA", "PHILIPPI", "LENTEGEUR", "MITCHELL'S PLAIN", "KAPTEINSKLIP"],
            'bellville-mutual': ["BELLVILLE", "SAREPTA", "PENTECH", "UNIBELL", "BELHAR", "LAVISTOWN", "BONTEHEUWEL", "LANGA", "MUTUAL", "MAITLAND"],
            // Northern Line via Century City — matches the ct_to_bellv timetable
            'ct-bellv': ["CAPE TOWN", "ESPLANADE", "YSTERPLAAT", "KENTEMADE", "CENTURY CITY", "AKASIA PARK", "MONTE VISTA", "DE GRENDEL", "AVONDALE", "OOSTERZEE", "BELLVILLE"],
            
            // GUARDIAN: Western Cape Expansion Paths
            'ct-malm': ["CAPE TOWN", "ESPLANADE", "YSTERPLAAT", "CENTURY CITY", "MONTE VISTA", "AVONDALE", "OOSTERZEE", "BELLVILLE", "STIKLAND", "BRACKENFELL", "EIKENFONTEIN", "KRAAIFONTEIN", "FISANTKRAAL", "MELLISH", "MIKPUNT", "KLIPHEUWEL", "WINTEVOGEL", "KALBASKRAAL", "ABBOTSDALE", "MALMESBURY"],
            'ct-flats': ["CAPE TOWN", "WOODSTOCK", "SALT RIVER", "KOEBERG RD", "MAITLAND", "MUTUAL", "NDABENI", "PINELANDS", "HAZENDAL", "ATHLONE", "CRAWFORD", "LANSDOWNE", "WETTON", "OTTERY", "SOUTHFIELD", "HEATHFIELD", "RETREAT"],
            // Nolungile follows ct_to_nolu: Esplanade / Ysterplaat, then Langa.
            // Philippi forks like Duff's Road — main Stock Road → Nolungile,
            // spur Lentegeur → Kapteinsklip (painted as a second polyline from
            // Philippi only, never a second Cape Town → Mutual line).
            'ct-nolu': ["CAPE TOWN", "ESPLANADE", "YSTERPLAAT", "MUTUAL", "LANGA", "BONTEHEUWEL", "NETREG", "HEIDEVELD", "NYANGA", "PHILIPPI", "STOCK ROAD", "MANDALAY", "NOLUNGILE"],
            // network-map_wc.png: Northern Line trunk via Mutual (not Century City,
            // not the Strand or Stellenbosch forks). Stikland is not adjacent to Du Toit.
            'ct-well': ["CAPE TOWN", "WOODSTOCK", "SALT RIVER", "KOEBERG RD", "MAITLAND", "WOLTEMADE", "MUTUAL", "THORNTON", "GOODWOOD", "VASCO", "ELSIES RIVER", "PAROW", "TYGERBERG", "BELLVILLE", "STIKLAND", "BRACKENFELL", "EIKENFONTEIN", "KRAAIFONTEIN", "MULDERSVLEI", "KLAPMUTS", "PAARL", "HUGUENOT", "DAL JOSAFAT", "MBEKWENI", "WELLINGTON"],
            'ct-kraai': ["CAPE TOWN", "WOODSTOCK", "SALT RIVER", "KOEBERG RD", "MAITLAND", "WOLTEMADE", "MUTUAL", "THORNTON", "GOODWOOD", "VASCO", "ELSIES RIVER", "PAROW", "TYGERBERG", "BELLVILLE", "STIKLAND", "BRACKENFELL", "EIKENFONTEIN", "KRAAIFONTEIN"],
            'ct-eerst': ["CAPE TOWN", "WOODSTOCK", "SALT RIVER", "KOEBERG RD", "MAITLAND", "WOLTEMADE", "MUTUAL", "THORNTON", "GOODWOOD", "VASCO", "ELSIES RIVER", "PAROW", "TYGERBERG", "BELLVILLE", "KUILS RIVER", "BLACKHEATH", "MELTONROSE", "EERSTE RIVER"],
            'ct-strnd': ["CAPE TOWN", "WOODSTOCK", "SALT RIVER", "KOEBERG RD", "MAITLAND", "WOLTEMADE", "MUTUAL", "THORNTON", "GOODWOOD", "VASCO", "ELSIES RIVER", "PAROW", "TYGERBERG", "BELLVILLE", "KUILS RIVER", "BLACKHEATH", "MELTONROSE", "EERSTE RIVER", "FAURE", "FIRGROVE", "SOMERSET WEST", "VAN DER STEL", "STRAND"],
            'eerst-dtoit': ["EERSTE RIVER", "LYNEDOCH", "VLOTTENBURG", "STELLENBOSCH", "DU TOIT"],
            'ct-simon': ["CAPE TOWN", "WOODSTOCK", "SALT RIVER", "OBSERVATORY", "MOWBRAY", "ROSEBANK", "RONDEBOSCH", "NEWLANDS", "CLAREMONT", "HARFIELD ROAD", "KENILWORTH", "WYNBERG", "WITTEBOME", "PLUMSTEAD", "STEURHOF", "DIEPRIVIER", "HEATHFIELD", "RETREAT", "STEENBERG", "LAKESIDE", "FALSE BAY", "MUIZENBERG", "ST JAMES", "KALK BAY", "FISH HOEK", "SUNNY COVE", "GLENCAIRN", "SIMON'S TOWN"],

            // --- KWAZULU-NATAL ---
            'kzn-umlazi': ["DURBAN YARD", "DURBAN", "BEREA ROAD", "DALBRIDGE", "CONGELLA", "UMBILO", "ROSSBURGH", "CLAIRWOOD", "MONTCLAIR", "MEREBANK", "REUNION", "ZWELETHU", "KWAMNYANDU", "LINDOKUHLE", "UMLAZI"],
            'kzn-bridgecity': ["BEREA ROAD", "DURBAN", "MOSES MABHIDA", "UMGENI", "BRIARDENE", "GREENWOOD PARK", "RED HILL", "AVOCA", "DUFF'S ROAD", "TEMBALIHLE", "KWAMASHU", "BRIDGE CITY"],
            'kzn-kwamashu': ["BEREA ROAD", "DURBAN", "MOSES MABHIDA", "UMGENI", "BRIARDENE", "GREENWOOD PARK", "RED HILL", "AVOCA", "DUFF'S ROAD", "TEMBALIHLE", "KWAMASHU"],
            'kzn-winklespruit': ["DURBAN YARD", "DURBAN", "BEREA ROAD", "DALBRIDGE", "CONGELLA", "UMBILO", "ROSSBURGH", "CLAIRWOOD", "MONTCLAIR", "MEREBANK", "PELGRIM", "ISIPINGO", "UMBOGINTWINI", "PAHLA", "AMANZIMTOTI", "DOONSIDE", "WARNER BEACH", "WINKLESPRUIT"],
            'kzn-catoridge': ["DURBAN YARD", "DURBAN", "BEREA ROAD", "DALBRIDGE", "CONGELLA", "UMBILO", "ROSSBURGH", "MOUNT VERNON", "CAVENDISH", "BURLINGTON", "SHALLCROSS", "KLAARWATER", "MARIANNHILL", "THORNWOOD", "SITUNDU HILLS", "DASSENHOEK", "KWANDENGEZI", "DELVILLE WOOD", "NSHONGWENI", "CLIFFDALE", "HAMMARSDALE", "KWATANDAZA", "GEORGEDALE", "CATO RIDGE"],
            'kzn-pinetown': ["DURBAN YARD", "DURBAN", "BEREA ROAD", "DALBRIDGE", "CONGELLA", "UMBILO", "ROSSBURGH", "SEA VIEW", "BELLAIR", "POET'S CORNER", "MALVERN", "ESCOMBE", "NORTHDENE", "MOSELEY", "GLEN PARK", "SARNIA", "PINETOWN"],
            'kzn-crossmoor': ["DURBAN YARD", "DURBAN", "BEREA ROAD", "DALBRIDGE", "CONGELLA", "UMBILO", "ROSSBURGH", "CLAIRWOOD", "MONTCLAIR", "MEREBANK", "HAVENSIDE", "BAYVIEW", "WESTCLIFF", "CHATSGLEN", "CROSSMOOR"],
            
            // --- EASTERN CAPE ---
            'ec-berlin': ["EAST LONDON", "SOUTHERNWOOD", "PANMURE", "CHISELHURST", "VINCENT", "CAMBRIDGE", "HIGHGATE", "HORSESHOE", "DAWN", "WILSONIA", "ARNOLDTON", "MTSOTSO", "MDANTSANE", "MOUNT RUTH", "EGERTON", "FORT JACKSON", "LONETREE", "BERLIN"]
        };

        // --- OSM rail tracks (static GeoJSON from scripts/build-rail-tracks.mjs) ---
        // Load baked route LineStrings + build a merged rail graph so we can
        // re-smooth station sequences (fixes straight-chord hops / missing routes).
        const RAIL_SNAP_MAX_M = 900;
        const RAIL_MAX_HOPS = 14000;
        /** Reject an OSM hop that wanders far off the station-to-station chord. */
        const RAIL_HOP_DETOUR_RATIO = 2.8;
        const RAIL_HOP_DETOUR_MIN_M = 900;
        /** If a hop's rail path passes another stop on this route, it skipped the order. */
        const RAIL_SKIP_STATION_M = 90;
        /** Reject an OSM hop that leaves the station-to-station corridor. */
        const RAIL_HOP_STRAY_M = 600;
        /**
         * How near the baked line must pass a station before we accept it as
         * this corridor. Station pins sit beside the track (Mutual is 1.5 km
         * out), and smooth rail matters more than touching the pin, so this only
         * has to reject a line belonging to a different corridor.
         */
        const RAIL_BAKED_COVER_M = 2000;
        /** Longest edge accepted from a baked line when rebuilding the graph. */
        const RAIL_MAX_BAKED_EDGE_M = 6000;
        /** Rail doubling back at a junction may nudge station order by this much. */
        const RAIL_BAKED_ORDER_SLACK_M = 1500;

        function railHaversineM(lat1, lon1, lat2, lon2) {
            const R = 6371000;
            const toRad = (d) => (d * Math.PI) / 180;
            const dLat = toRad(lat2 - lat1);
            const dLon = toRad(lon2 - lon1);
            const a = Math.sin(dLat / 2) ** 2 +
                Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
            return 2 * R * Math.asin(Math.sqrt(a));
        }

        function railQuantizeKey(lat, lon) {
            return `${Math.round(lat / 0.00015)},${Math.round(lon / 0.00015)}`;
        }

        function buildRailGraphFromFeatures(features) {
            const nodes = [];
            const keyToId = new Map();
            const adj = new Map();
            const getOrCreate = (lat, lon) => {
                const k = railQuantizeKey(lat, lon);
                if (keyToId.has(k)) return keyToId.get(k);
                const id = nodes.length;
                nodes.push({ lat, lon });
                keyToId.set(k, id);
                adj.set(id, []);
                return id;
            };
            const addEdge = (a, b, w) => {
                adj.get(a).push({ to: b, w });
                adj.get(b).push({ to: a, w });
            };
            for (const f of features || []) {
                const geom = f?.geometry;
                if (!geom) continue;
                const lines = geom.type === 'LineString'
                    ? [geom.coordinates]
                    : (geom.type === 'MultiLineString' ? geom.coordinates : []);
                for (const line of lines) {
                    let prev = null;
                    for (const pair of line) {
                        if (!pair || pair.length < 2) continue;
                        const [lon, lat] = pair;
                        if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
                        const id = getOrCreate(lat, lon);
                        if (prev != null && prev !== id) {
                            const A = nodes[prev];
                            const B = nodes[id];
                            const w = railHaversineM(A.lat, A.lon, B.lat, B.lon);
                            // Keep the bake's honest station-to-station chords (up to ~3.2 km
                            // where OSM has no rail) but drop teleports from a stale file
                            if (w > 0 && w < RAIL_MAX_BAKED_EDGE_M) addEdge(prev, id, w);
                        }
                        prev = id;
                    }
                }
            }
            return { nodes, adj };
        }

        function nearestRailNode(graph, lat, lon, maxM = RAIL_SNAP_MAX_M) {
            let best = null;
            let bestD = Infinity;
            for (let id = 0; id < graph.nodes.length; id++) {
                if (!graph.adj.get(id)?.length) continue;
                const n = graph.nodes[id];
                const d = railHaversineM(lat, lon, n.lat, n.lon);
                if (d < bestD) { bestD = d; best = id; }
            }
            if (best == null || bestD > maxM) return null;
            return best;
        }

        function railPathLengthM(graph, nodePath) {
            if (!graph || !nodePath || nodePath.length < 2) return 0;
            let sum = 0;
            for (let i = 1; i < nodePath.length; i++) {
                const a = graph.nodes[nodePath[i - 1]];
                const b = graph.nodes[nodePath[i]];
                if (!a || !b) continue;
                sum += railHaversineM(a.lat, a.lon, b.lat, b.lon);
            }
            return sum;
        }

        function hopDetourTooLong(chordM, railM) {
            if (!Number.isFinite(railM) || railM <= 0) return true;
            if (!Number.isFinite(chordM) || chordM <= 0) return railM > RAIL_HOP_DETOUR_MIN_M;
            return railM > Math.max(chordM * RAIL_HOP_DETOUR_RATIO, chordM + RAIL_HOP_DETOUR_MIN_M);
        }

        function pointToSegmentM(pLat, pLon, aLat, aLon, bLat, bLon) {
            const lat0 = ((aLat + bLat) / 2) * Math.PI / 180;
            const toXY = (lat, lon) => [
                lon * Math.PI / 180 * 6371000 * Math.cos(lat0),
                lat * Math.PI / 180 * 6371000
            ];
            const [pX, pY] = toXY(pLat, pLon);
            const [aX, aY] = toXY(aLat, aLon);
            const [bX, bY] = toXY(bLat, bLon);
            const abx = bX - aX;
            const aby = bY - aY;
            const len2 = abx * abx + aby * aby;
            if (len2 < 1) return Math.hypot(pX - aX, pY - aY);
            let t = ((pX - aX) * abx + (pY - aY) * aby) / len2;
            t = Math.max(0, Math.min(1, t));
            return Math.hypot(pX - (aX + t * abx), pY - (aY + t * aby));
        }

        function railHopStraysFromChord(graph, nodePath, a, b, maxM = RAIL_HOP_STRAY_M) {
            if (!graph || !nodePath || nodePath.length < 3 || !a || !b) return false;
            for (let k = 1; k < nodePath.length - 1; k++) {
                const n = graph.nodes[nodePath[k]];
                if (!n) continue;
                if (pointToSegmentM(n.lat, n.lon, a.lat, a.lon, b.lat, b.lon) > maxM) return true;
            }
            return false;
        }

        /** True when the hop's rail path passes a different stop on this route. */
        function railHopSkipsRouteStop(graph, nodePath, stops, hopIndex) {
            if (!graph || !nodePath || nodePath.length < 3 || !stops) return false;
            for (let k = 1; k < nodePath.length - 1; k++) {
                const n = graph.nodes[nodePath[k]];
                if (!n) continue;
                for (let j = 0; j < stops.length; j++) {
                    if (j === hopIndex || j === hopIndex + 1) continue;
                    const s = stops[j];
                    if (!s || !Number.isFinite(s.lat) || !Number.isFinite(s.lon)) continue;
                    if (railHaversineM(n.lat, n.lon, s.lat, s.lon) < RAIL_SKIP_STATION_M) return true;
                }
            }
            return false;
        }

        function shortestRailPath(graph, startId, endId) {
            if (startId === endId) return [startId];
            const dist = new Map([[startId, 0]]);
            const prev = new Map();
            const pq = [[0, startId]];
            let hops = 0;
            while (pq.length) {
                let minIdx = 0;
                for (let i = 1; i < pq.length; i++) {
                    if (pq[i][0] < pq[minIdx][0]) minIdx = i;
                }
                const [d, u] = pq.splice(minIdx, 1)[0];
                if (d !== dist.get(u)) continue;
                if (u === endId) break;
                if (++hops > RAIL_MAX_HOPS) return null;
                for (const { to, w } of graph.adj.get(u) || []) {
                    const nd = d + w;
                    if (nd < (dist.get(to) ?? Infinity)) {
                        dist.set(to, nd);
                        prev.set(to, u);
                        pq.push([nd, to]);
                    }
                }
            }
            if (!prev.has(endId) && startId !== endId) return null;
            const path = [endId];
            for (let cur = endId; cur !== startId; ) {
                cur = prev.get(cur);
                if (cur == null) return null;
                path.push(cur);
            }
            path.reverse();
            return path;
        }

        function clipBakedHop(latlngs, a, b) {
            if (!latlngs || latlngs.length < 3 || !a || !b) return null;
            const i1 = nearestPathIndex(latlngs, a.lat, a.lon);
            const i2 = nearestPathIndex(latlngs, b.lat, b.lon);
            if (i1 < 0 || i2 < 0 || i1 === i2) return null;
            const step = i1 < i2 ? 1 : -1;
            const slice = [];
            for (let i = i1; ; i += step) {
                slice.push(latlngs[i]);
                if (i === i2) break;
            }
            const trimmed = dropOutAndBack(slice);
            return trimmed && trimmed.length > 2 ? trimmed : null;
        }

        function dropOutAndBack(seg, toleranceM = 40) {
            if (!Array.isArray(seg) || seg.length < 4) return seg;
            let current = seg;
            for (let pass = 0; pass < 6; pass++) {
                const out = [];
                let i = 0;
                while (i < current.length) {
                    const [latA, lonA] = current[i];
                    let jump = -1;
                    for (let j = current.length - 1; j > i + 2; j--) {
                        if (railHaversineM(latA, lonA, current[j][0], current[j][1]) <= toleranceM) {
                            let far = 0;
                            for (let k = i; k <= j; k++) {
                                const d = railHaversineM(latA, lonA, current[k][0], current[k][1]);
                                if (d > far) far = d;
                            }
                            if (far > toleranceM) jump = j;
                            break;
                        }
                    }
                    out.push(current[i]);
                    i = jump > i ? jump + 1 : i + 1;
                }
                if (out.length < 2 || out.length === current.length) return out.length > 1 ? out : current;
                current = out;
            }
            return current;
        }

        function stitchBakedStops(baked, stops) {
            if (!baked || baked.length < 2 || !Array.isArray(stops) || stops.length < 2) return null;
            const out = [];
            for (let i = 0; i < stops.length - 1; i++) {
                const seg = clipBakedHop(baked, stops[i], stops[i + 1]);
                if (!seg || seg.length < 2) return null;
                if (!out.length) out.push(...seg);
                else out.push(...seg.slice(1));
            }
            return out.length > 1 ? out : null;
        }

        function smoothStopsOnRailGraph(graph, stops, baked) {
            if (!graph?.nodes?.length || !Array.isArray(stops) || stops.length < 2) return null;
            const out = [];
            let railHops = 0;
            for (let i = 0; i < stops.length - 1; i++) {
                const a = stops[i];
                const b = stops[i + 1];
                if (!a || !b || !Number.isFinite(a.lat) || !Number.isFinite(b.lat)) continue;
                const snapA = nearestRailNode(graph, a.lat, a.lon);
                const snapB = nearestRailNode(graph, b.lat, b.lon);
                let usedRail = false;
                if (snapA != null && snapB != null) {
                    const nodePath = shortestRailPath(graph, snapA, snapB);
                    if (nodePath && nodePath.length >= 2) {
                        const chordM = railHaversineM(a.lat, a.lon, b.lat, b.lon);
                        const railM = railPathLengthM(graph, nodePath);
                        const strayMax = Math.max(RAIL_HOP_STRAY_M, chordM * 0.65);
                        const skips = railHopSkipsRouteStop(graph, nodePath, stops, i);
                        const strays = railHopStraysFromChord(graph, nodePath, a, b, strayMax);
                        if (!skips && !strays && !hopDetourTooLong(chordM, railM)) {
                            const seg = nodePath.map((id) => [graph.nodes[id].lat, graph.nodes[id].lon]);
                            if (!out.length) out.push(...seg);
                            else out.push(...seg.slice(1));
                            railHops++;
                            usedRail = true;
                        }
                    }
                }
                if (!usedRail) {
                    const clipped = clipBakedHop(baked, a, b);
                    if (clipped) {
                        if (!out.length) out.push(...clipped);
                        else out.push(...clipped.slice(1));
                        railHops++;
                        usedRail = true;
                    }
                }
                if (!usedRail) {
                    if (!out.length) out.push([a.lat, a.lon]);
                    out.push([b.lat, b.lon]);
                }
            }
            if (out.length < 2 || railHops === 0) return null;
            const deduped = [out[0]];
            for (let i = 1; i < out.length; i++) {
                const p = out[i];
                const prev = deduped[deduped.length - 1];
                if (p[0] !== prev[0] || p[1] !== prev[1]) deduped.push(p);
            }
            return deduped.length > 1 ? deduped : null;
        }

        function nearestPathIndex(path, lat, lon) {
            if (!path?.length) return -1;
            let best = 0;
            let bestD = Infinity;
            for (let i = 0; i < path.length; i++) {
                const dLat = path[i][0] - lat;
                const dLon = path[i][1] - lon;
                const d = dLat * dLat + dLon * dLon;
                if (d < bestD) { bestD = d; best = i; }
            }
            return best;
        }

        async function loadRailTrackBundle(region) {
            const byId = new Map();
            const goldById = new Map();
            const stationOrderById = new Map();
            let graph = null;
            try {
                const base = (typeof window.APP_BASE === 'string' && window.APP_BASE)
                    ? window.APP_BASE
                    : '/';
                const root = base.endsWith('/') ? base : `${base}/`;
                // /tracks/ (not /data/) — production rsync excludes metrorail-app/data/
                const url = `${root}tracks/rail-tracks-${region}.geojson`;
                const res = await fetch(url, { cache: 'default' });
                if (!res.ok) return { byId, goldById, graph: null, stationOrderById };
                const fc = await res.json();
                const features = fc.features || [];
                for (const f of features) {
                    const id = f.properties?.routeId;
                    const geom = f.geometry;
                    if (!id || !geom) continue;
                    let latlngs = [];
                    if (geom.type === 'LineString') {
                        latlngs = geom.coordinates.map(([lon, lat]) => [lat, lon]);
                    } else if (geom.type === 'MultiLineString') {
                        // Keep as separate lines — do NOT concatenate (creates teleport chords)
                        let best = [];
                        for (const line of geom.coordinates) {
                            const ll = line.map(([lon, lat]) => [lat, lon]);
                            if (ll.length > best.length) best = ll;
                        }
                        latlngs = best;
                    }
                    if (latlngs.length > 1) {
                        byId.set(id, latlngs);
                        goldById.set(id, latlngs.map((p) => [p[0], p[1]]));
                    }
                    // Manual patches set stationOrderOverride so paint follows
                    // Ndabeni/Pinelands (or any edited list) instead of STATIC.
                    const names = f.properties?.stationNames;
                    if (f.properties?.stationOrderOverride && Array.isArray(names) && names.length >= 2) {
                        stationOrderById.set(id, names.map((n) => String(n || '').replace(/ STATION$/i, '').trim().toUpperCase()).filter(Boolean));
                    }
                }
                graph = buildRailGraphFromFeatures(features);
            } catch (e) {
                console.warn('Guardian: OSM track GeoJSON unavailable, using station chords.', e);
            }
            return { byId, goldById, graph, stationOrderById };
        }

        /** Baked OSM LineString may only be used if stations appear along it in list order. */
        function pathVisitsStopsInOrder(latlngs, stops) {
            if (!latlngs || latlngs.length < 2 || !stops || stops.length < 2) return false;
            const along = stopsAlongPath(latlngs, stops);
            if (!along) return false;
            return isMonotonic(along.map((p) => p.alongM));
        }

        /** Cumulative metres to each vertex of a [lat,lon][] path. */
        function pathCumulativeM(latlngs) {
            const cum = [0];
            for (let i = 1; i < latlngs.length; i++) {
                cum.push(cum[i - 1] + railHaversineM(
                    latlngs[i - 1][0], latlngs[i - 1][1], latlngs[i][0], latlngs[i][1]
                ));
            }
            return cum;
        }

        /**
         * Project every stop onto the line: how far off it sits, and how far
         * along the line it lands. Segment projection, not nearest vertex, so a
         * long straight hop between two vertices still counts as covered.
         */
        function stopsAlongPath(latlngs, stops) {
            if (!latlngs || latlngs.length < 2 || !stops || stops.length < 2) return null;
            const cum = pathCumulativeM(latlngs);
            const out = [];
            for (const s of stops) {
                if (!s || !Number.isFinite(s.lat) || !Number.isFinite(s.lon)) return null;
                let bestD = Infinity;
                let bestAlong = 0;
                for (let i = 1; i < latlngs.length; i++) {
                    const a = latlngs[i - 1];
                    const b = latlngs[i];
                    const d = pointToSegmentM(s.lat, s.lon, a[0], a[1], b[0], b[1]);
                    if (d < bestD) {
                        bestD = d;
                        const segM = cum[i] - cum[i - 1];
                        const t = segM > 0 ? segmentFraction(s.lat, s.lon, a[0], a[1], b[0], b[1]) : 0;
                        bestAlong = cum[i - 1] + segM * t;
                    }
                }
                out.push({ name: s.name, offM: bestD, alongM: bestAlong });
            }
            return out;
        }

        function segmentFraction(pLat, pLon, aLat, aLon, bLat, bLon) {
            const lat0 = ((aLat + bLat) / 2) * Math.PI / 180;
            const toXY = (lat, lon) => [
                lon * Math.PI / 180 * 6371000 * Math.cos(lat0),
                lat * Math.PI / 180 * 6371000
            ];
            const [pX, pY] = toXY(pLat, pLon);
            const [aX, aY] = toXY(aLat, aLon);
            const [bX, bY] = toXY(bLat, bLon);
            const abx = bX - aX;
            const aby = bY - aY;
            const len2 = abx * abx + aby * aby;
            if (len2 < 1) return 0;
            const t = ((pX - aX) * abx + (pY - aY) * aby) / len2;
            return Math.max(0, Math.min(1, t));
        }

        /** Station order may run either way along the baked line. */
        function isMonotonic(values, slackM = RAIL_BAKED_ORDER_SLACK_M) {
            let up = true;
            let down = true;
            for (let i = 1; i < values.length; i++) {
                if (values[i] < values[i - 1] - slackM) up = false;
                if (values[i] > values[i - 1] + slackM) down = false;
            }
            return up || down;
        }

        /**
         * A baked line is paintable when it actually passes every station on the
         * route, in order. Straight hops inside it are fine (the bake keeps the
         * chord where OSM has no rail); a line that stops short of a terminus is
         * not, which is what used to leave Cato Ridge unconnected.
         */
        function bakedLineCoversStops(latlngs, stops) {
            const along = stopsAlongPath(latlngs, stops);
            if (!along) return false;
            for (const p of along) {
                if (!(p.offM <= RAIL_BAKED_COVER_M)) return false;
            }
            return pathVisitsStopsInOrder(latlngs, stops);
        }

        /**
         * KZN geometry is kept exactly as it paints today, by request. Its only
         * ghost rows are Durban Yard (plus Poet's Corner / Sarnia on Pinetown),
         * and the Berea Road corridor forks at Duff's Road for the kwaMashu and
         * Bridge City branches, so that shape is deliberate rather than damage.
         */
        const GHOST_GEOMETRY_REGIONS = new Set(['KZN']);

        /**
         * Which stops define this corridor's shape.
         *
         * A timetable sheet carries the whole line's station skeleton but only
         * one corridor's train columns. The WC Northern Line sheets list all
         * three branches, so `well_to_ct_weekday` has rows for Stellenbosch and
         * Strand even though no Wellington train (3500-3516) calls there. Those
         * rows have no times, and the route assembly already flags them
         * `inactive` -- it just kept painting through them, which is why Cape
         * Town <-> Wellington ran STIKLAND -> DU TOIT -> Stellenbosch -> Strand
         * -> Kuils River -> BELLVILLE instead of STIKLAND -> BELLVILLE.
         *
         * The bake drops those rows (`hasTimes`), and the served stops then match
         * the baked corridor exactly on every GP, WC and EC route. Painting the
         * served stops is what keeps the map and the bake describing one line.
         * Ghost rows still register as `geometryStations` for disruption paths.
         */
        /**
         * A corridor also forks. One Nolungile working (train 9408 of 10) detours
         * Stock Road -> Kapteinsklip -> Mitchell's Plain -> Lentegeur and rejoins
         * at Philippi, exactly as the KZN Berea Road line forks at Duff's Road
         * for Bridge City. Those three stops stay off the main Nolungile polyline
         * (Philippi -> Stock Road -> Mandalay -> Nolungile) so the corridor is
         * not dragged around the Cape Flats. They are painted as a second spur
         * that ends at Kapteinsklip.
         *
         * A stop carried by a single train on a sheet that runs several is a
         * branch or an extension working rather than part of the line's shape.
         * It keeps its marker and its own route; it just does not bend this one.
         */
        const BRANCH_TRAIN_THRESHOLD = 2;
        const MIN_TRAINS_TO_JUDGE = 4;
        const NOLU_KAPTEINSKLIP_SPUR = ["PHILIPPI", "LENTEGEUR", "MITCHELL'S PLAIN", "KAPTEINSKLIP"];
        const KZN_NORTH_TRUNK = ["BEREA ROAD", "DURBAN", "MOSES MABHIDA", "UMGENI", "BRIARDENE", "GREENWOOD PARK", "RED HILL", "AVOCA", "DUFF'S ROAD"];
        const KZN_BRIDGE_CITY_MAIN = [...KZN_NORTH_TRUNK, "BRIDGE CITY"];
        const KZN_KWAMASHU_MAIN = [...KZN_NORTH_TRUNK, "TEMBALIHLE", "KWAMASHU"];
        const KZN_KWAMASHU_SPUR = ["DUFF'S ROAD", "TEMBALIHLE", "KWAMASHU"];
        const KZN_MAP_KWAMASHU_ID = 'kzn-kwamashu';
        const DEFAULT_KZN_BRIDGE_FORK = {
            at: "DUFF'S ROAD",
            branches: {
                a: { id: 'a', stops: ['TEMBALIHLE', 'KWAMASHU'] },
                b: { id: 'b', stops: ['BRIDGE CITY'] }
            }
        };
        let liveTrackForks = {};
        let trackEdit = null;

        function namedRouteStops(routeObj, nameList) {
            const byName = new Map();
            (routeObj.validStops || []).forEach((s) => {
                const name = String(s?.name || '').toUpperCase().trim();
                if (name && !byName.has(name)) byName.set(name, s);
            });
            const stops = (nameList || [])
                .map((name) => byName.get(String(name || '').toUpperCase().trim()))
                .filter((s) => s && Number.isFinite(s.lat) && Number.isFinite(s.lon));
            return stops.length >= 2 ? stops : [];
        }

        function forkIsUsable(raw) {
            if (!raw || !raw.at) return false;
            const branches = raw.branches && typeof raw.branches === 'object' ? Object.values(raw.branches) : [];
            return branches.filter((b) => b && Array.isArray(b.stops) && b.stops.length).length >= 2;
        }

        function publishedForkForRoute(routeId) {
            const raw = liveTrackForks && routeId ? liveTrackForks[routeId] : null;
            if (forkIsUsable(raw)) return raw;
            if (routeId === 'kzn-bridgecity') return DEFAULT_KZN_BRIDGE_FORK;
            return null;
        }

        function isKznNorthMapLine(routeId) {
            return routeId === 'kzn-bridgecity' || routeId === KZN_MAP_KWAMASHU_ID;
        }

        function kznNorthBakeId(routeId) {
            return isKznNorthMapLine(routeId) ? 'kzn-bridgecity' : routeId;
        }

        function bakedLineFor(routeId, trackBundle) {
            const bakeId = kznNorthBakeId(routeId);
            if (trackEdit && trackEdit.goldCoords && trackEdit.goldCoords.length > 1
                && kznNorthBakeId(trackEdit.routeId) === bakeId) {
                return trackEdit.goldCoords;
            }
            const gold = trackBundle?.goldById?.get(bakeId);
            if (gold && gold.length > 1) return gold;
            return trackBundle?.byId?.get(bakeId);
        }

        function forkArmNames(fork, destName) {
            const at = String(fork?.at || '').toUpperCase().trim();
            const branches = fork?.branches && typeof fork.branches === 'object'
                ? Object.values(fork.branches).filter((b) => b && Array.isArray(b.stops) && b.stops.length)
                : [];
            const dest = String(destName || '').replace(/ STATION$/i, '').toUpperCase().trim();
            const destArm = branches.find((b) => (b.stops || []).some((s) => String(s).toUpperCase().trim() === dest))
                || branches[1]
                || { stops: [] };
            const otherArm = branches.find((b) => b !== destArm) || { stops: [] };
            return { at, destArm: destArm.stops || [], otherArm: otherArm.stops || [] };
        }

        function kznBridgeCityMainStops(routeObj) {
            const fork = publishedForkForRoute(routeObj.routeId);
            if (fork && routeObj.routeId === 'kzn-bridgecity') {
                const dest = String(routeObj.destB || 'BRIDGE CITY').replace(/ STATION$/i, '');
                const { at, destArm } = forkArmNames(fork, dest);
                const names = [];
                for (const n of KZN_BRIDGE_CITY_MAIN) {
                    names.push(n);
                    if (n === at) break;
                }
                destArm.forEach((n) => {
                    const up = String(n).toUpperCase().trim();
                    if (up && names.indexOf(up) < 0) names.push(up);
                });
                const stops = namedRouteStops(routeObj, names);
                if (stops.length >= 2) return stops;
            }
            return namedRouteStops(routeObj, KZN_BRIDGE_CITY_MAIN);
        }

        function corridorGeometryStops(routeObj) {
            if (trackEdit && trackEdit.routeId === (routeObj && routeObj.routeId) && trackEdit.stops && trackEdit.stops.length > 1) {
                return trackEdit.stops;
            }
            const all = routeObj.validStops || [];
            if (routeObj.routeId === KZN_MAP_KWAMASHU_ID) {
                const main = namedRouteStops(routeObj, KZN_KWAMASHU_MAIN);
                if (main.length >= 2) return main;
            }
            if (routeObj.routeId === 'kzn-bridgecity') {
                const main = kznBridgeCityMainStops(routeObj);
                if (main.length >= 2) return main;
            }
            if (GHOST_GEOMETRY_REGIONS.has(routeObj.region)) return all;
            const served = all.filter((s) => s && !s.inactive);
            if (served.length < 2) return all;
            if (!(routeObj.trainCount >= MIN_TRAINS_TO_JUDGE)) return served;
            const corridor = served.filter((s) => (
                !Number.isFinite(s.servedTrains) || s.servedTrains >= BRANCH_TRAIN_THRESHOLD
            ));
            return corridor.length > 1 ? corridor : served;
        }

        function noluKapteinsklipSpurStops(routeObj) {
            if (!routeObj || routeObj.routeId !== 'ct-nolu') return [];
            const byName = new Map();
            (routeObj.validStops || []).forEach((s) => {
                const name = String(s?.name || '').toUpperCase().trim();
                if (name && !byName.has(name)) byName.set(name, s);
            });
            const stops = NOLU_KAPTEINSKLIP_SPUR
                .map((name) => byName.get(name))
                .filter((s) => s && Number.isFinite(s.lat) && Number.isFinite(s.lon));
            return stops.length >= 2 ? stops : [];
        }

        /**
         * Strict paint rule: consecutive stations in route order.
         * OSM may only fill the hop between station i and i+1 (no shortcuts, no skips).
         */
        function resolveStopsLatLngs(stops, routeObj, trackBundle, preferBakeId) {
            if (trackEdit && trackEdit.routeId === routeObj.routeId && trackEdit.coords && trackEdit.coords.length > 1) {
                return trackEdit.coords;
            }
            const chords = (stops.length > 1)
                ? stops.map((s) => [s.lat, s.lon])
                : (routeObj.coords || []);
            const bundle = trackBundle || { byId: new Map(), goldById: new Map(), graph: null };
            const bakedId = preferBakeId || kznNorthBakeId(routeObj.routeId);
            const baked = bakedLineFor(bakedId, bundle);
            const held = GHOST_GEOMETRY_REGIONS.has(routeObj.region);
            const bakedIsUsable = baked && baked.length > 1 && bakedLineCoversStops(baked, stops);

            // kzn-bridgecity is one LineString that runs Duff's Road ->
            // Tembalihle -> kwaMashu and doubles back to Bridge City. Returning
            // the whole bake, or graph-smoothing that bake, paints Berea Road
            // to Bridge City via kwaMashu. Hop-stitch with dropOutAndBack keeps
            // the Bridge City trunk and the kwaMashu spur as two lines.
            if (isKznNorthMapLine(routeObj.routeId) && !preferBakeId && baked) {
                const stitched = stitchBakedStops(baked, stops);
                if (stitched && stitched.length > 1) return stitched;
            }

            // The baked corridor is one continuous OSM line for exactly this
            // route, so it is the smoothest thing we can draw. Re-deriving it
            // hop by hop re-enters yard throats the bake already routed around,
            // which is where Cape Town <-> Wellington picked up 574 m, 376 m and
            // 142 m kinks that are not in the bake. Held regions keep today's
            // order because their bakes are the ones carrying the kinks.
            // A borrowed bake (Nolungile's Kapteinsklip spur uses ct-kapteinsklip)
            // must be sliced to the spur stops. Returning the whole bake drew a
            // second Cape Town → Mutual line via Woodstock.
            if (!held && bakedIsUsable) {
                if (preferBakeId && preferBakeId !== routeObj.routeId) {
                    const sliced = clipBakedHop(baked, stops[0], stops[stops.length - 1]);
                    if (sliced && sliced.length > 1) return sliced;
                } else {
                    return baked;
                }
            }

            if (bundle.graph) {
                const smoothed = smoothStopsOnRailGraph(bundle.graph, stops, baked);
                if (smoothed && smoothed.length > 1) return smoothed;
            }
            if (bakedIsUsable) return baked;
            return chords;
        }

        function resolveRouteLatLngs(routeObj, trackBundle) {
            return resolveStopsLatLngs(corridorGeometryStops(routeObj), routeObj, trackBundle);
        }

        function kznKwamashuSpurStops(routeObj) {
            if (!routeObj || routeObj.routeId !== 'kzn-bridgecity') return [];
            const fork = publishedForkForRoute(routeObj.routeId);
            if (fork) {
                const dest = String(routeObj.destB || 'BRIDGE CITY').replace(/ STATION$/i, '');
                const { at, otherArm } = forkArmNames(fork, dest);
                const names = [at, ...otherArm.map((n) => String(n).toUpperCase().trim())].filter(Boolean);
                const unique = [];
                names.forEach((n) => { if (unique.indexOf(n) < 0) unique.push(n); });
                const stops = namedRouteStops(routeObj, unique);
                if (stops.length >= 2) return stops;
            }
            return namedRouteStops(routeObj, KZN_KWAMASHU_SPUR);
        }

        function resolveKznKwamashuSpurLatLngs(routeObj, trackBundle) {
            const stops = kznKwamashuSpurStops(routeObj);
            if (stops.length < 2) return null;
            const baked = bakedLineFor('kzn-bridgecity', trackBundle);
            const stitched = baked ? stitchBakedStops(baked, stops) : null;
            if (stitched && stitched.length > 1) return stitched;
            const chords = stops.map((s) => [s.lat, s.lon]);
            return chords.length > 1 ? chords : null;
        }

        function resolveNoluKapteinsklipSpurLatLngs(routeObj, trackBundle) {
            const stops = noluKapteinsklipSpurStops(routeObj);
            if (stops.length < 2) return null;
            const baked = trackBundle?.byId?.get('ct-kapteinsklip');
            const sliced = baked ? clipBakedHop(baked, stops[0], stops[stops.length - 1]) : null;
            if (sliced && sliced.length > 1) return sliced;
            return resolveStopsLatLngs(stops, routeObj, trackBundle, 'ct-kapteinsklip');
        }

        // --- MAP LOGIC (Dynamic Region & DB Sync) ---
        const VALID_MAP_REGIONS = ['GP', 'WC', 'KZN', 'EC'];
        const DEFAULT_REGION_SLUGS = {
            GP: 'gauteng',
            WC: 'western-cape',
            KZN: 'kwazulu-natal',
            EC: 'eastern-cape'
        };

        function readSavedAppRegion() {
            try {
                const stored = localStorage.getItem('userRegion');
                if (stored && VALID_MAP_REGIONS.includes(stored)) return stored;
            } catch (e) {}
            return null;
        }

        function isMapTabEmbed() {
            try { return new URLSearchParams(location.search).get('embed') === '1'; } catch (_) { return false; }
        }

        function isMapOperator() {
            try {
                if (window.__ntAdminAuthed === true) return true;
                if (document.documentElement.getAttribute('data-admin-authed') === '1') return true;
                if (window.parent && window.parent !== window && window.parent.__ntAdminAuthed === true) return true;
                if (localStorage.getItem('ntOperatorAuthed') === '1') return true;
            } catch (_) {}
            return false;
        }

        function mapHasStationFocus() {
            try { return !!String(new URLSearchParams(location.search).get('station') || '').trim(); } catch (_) { return false; }
        }

        /** Map view region only — never overwrite a returning user's saved app region/route. */
        function resolveMapRegion() {
            try {
                const q = new URLSearchParams(location.search).get('region');
                if (q) {
                    const up = String(q).toUpperCase();
                    if (VALID_MAP_REGIONS.includes(up)) {
                        if (!isMapTabEmbed()) {
                            try { sessionStorage.setItem('nt_mapViewRegion', up); } catch (e) {}
                        }
                        return up;
                    }
                }
            } catch (e) {}
            // Live-tracking Map tab follows the app pin / selected region.
            // The sidenav GPS network map still remembers its last viewed region.
            if (!isMapTabEmbed()) {
                try {
                    const session = sessionStorage.getItem('nt_mapViewRegion');
                    if (session && VALID_MAP_REGIONS.includes(session)) return session;
                } catch (e) {}
            }
            const saved = readSavedAppRegion();
            if (saved) return saved;
            // Station preview and the in-app map tab still need a region to draw.
            // Do not write that fallback onto the phone.
            if (isMapTabEmbed() || mapHasStationFocus()) return 'GP';
            return null;
        }

        function showMapRegionGate() {
            document.documentElement.classList.add('nt-map-needs-region');
            const gate = document.getElementById('map-region-gate');
            if (gate) gate.classList.remove('hidden');
            const placeholder = document.getElementById('map-placeholder');
            if (placeholder) placeholder.style.display = 'none';
            const back = document.getElementById('map-back-link');
            if (back) {
                const base = (typeof window.APP_BASE === 'string' ? window.APP_BASE : '/').replace(/\/?$/, '/');
                back.setAttribute('data-href', base);
                back.setAttribute('aria-label', 'Back to Next Train');
            }
        }

        function bindMapRegionGate() {
            const gate = document.getElementById('map-region-gate');
            if (!gate || gate.dataset.bound === '1') return;
            gate.dataset.bound = '1';
            gate.querySelectorAll('[data-region]').forEach((btn) => {
                btn.addEventListener('click', () => switchMapRegion(btn.getAttribute('data-region')));
            });
        }

        function regionRoutesHref(region) {
            const slugs = (typeof window.REGION_SEO_SLUGS === 'object' && window.REGION_SEO_SLUGS)
                ? window.REGION_SEO_SLUGS
                : DEFAULT_REGION_SLUGS;
            const slug = slugs[region] || DEFAULT_REGION_SLUGS[region] || 'gauteng';
            const base = (typeof window.APP_BASE === 'string' ? window.APP_BASE : '/').replace(/\/?$/, '/');
            return `${base}regions/${slug}.html`;
        }

        function appHomeHref() {
            return (typeof window.APP_BASE === 'string' ? window.APP_BASE : '/').replace(/\/?$/, '/');
        }

        /** A first visit has not picked a regular route. Back opens Welcome, not the region timetable. */
        function coldMapVisitor() {
            try {
                if (localStorage.getItem('welcomeSeen') === 'true') return false;
                for (let i = 0; i < localStorage.length; i++) {
                    const key = localStorage.key(i);
                    if (key && key.indexOf('defaultRoute_') === 0 && localStorage.getItem(key)) return false;
                }
            } catch (e) {}
            return true;
        }

        function syncMapChromeRegion(region) {
            const code = VALID_MAP_REGIONS.includes(region) ? region : 'GP';
            const label = document.getElementById('region-toggle-label');
            if (label) label.textContent = code;
            const btn = document.getElementById('region-toggle-btn');
            if (btn) btn.setAttribute('aria-label', `Map region ${code}. Change region`);
            document.querySelectorAll('#region-panel [data-region]').forEach((el) => {
                el.classList.toggle('is-active', el.getAttribute('data-region') === code);
            });
            const back = document.getElementById('map-back-link');
            if (!back) return;
            if (coldMapVisitor()) {
                back.setAttribute('data-href', appHomeHref());
                back.setAttribute('aria-label', 'Back to Next Train');
                return;
            }
            back.setAttribute('data-href', regionRoutesHref(code));
        }

        function switchMapRegion(region) {
            const code = String(region || '').toUpperCase();
            if (!VALID_MAP_REGIONS.includes(code)) return;
            try { sessionStorage.setItem('nt_mapViewRegion', code); } catch (e) {}
            // Persist to app profile only when the user has never chosen a region
            try {
                if (!localStorage.getItem('userRegion')) {
                    localStorage.setItem('userRegion', code);
                }
            } catch (e) {}
            try {
                const url = new URL(location.href);
                url.searchParams.set('region', code);
                location.assign(url.toString());
            } catch (e) {
                location.reload();
            }
        }

        function showMapColdStartPanel(err) {
            console.warn("Guardian: Map Init Failed (cold-start safe).", err);
            const placeholder = document.getElementById('map-placeholder');
            if (placeholder) placeholder.style.display = 'none';
            const panel = document.getElementById('map-cold-start');
            if (panel) panel.classList.remove('hidden');
            const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
            const title = document.getElementById('map-cold-start-title');
            const body = document.getElementById('map-cold-start-body');
            if (title) title.textContent = offline ? 'Map isn’t available offline' : 'Couldn’t load map data';
            if (body) {
                body.textContent = offline
                    ? 'This phone does not have a saved copy of this region’s map yet. Open the map once while you are online, then this view will work without a signal.'
                    : 'New here? Pick a region or open the main app to download schedules first. The map works without a prior visit when you are online.';
            }
        }

        function bindMapRegionPicker() {
            const picker = document.getElementById('region-picker');
            const toggle = document.getElementById('region-toggle-btn');
            if (!picker || !toggle || picker.dataset.bound === '1') return;
            picker.dataset.bound = '1';

            const closePicker = () => {
                picker.classList.remove('is-open');
                toggle.setAttribute('aria-expanded', 'false');
                const panel = document.getElementById('region-panel');
                if (panel) {
                    panel.classList.remove('is-viewport-clamped');
                    panel.style.position = '';
                    panel.style.left = '';
                    panel.style.right = '';
                    panel.style.top = '';
                    panel.style.width = '';
                }
            };
            const openPicker = () => {
                const legend = document.getElementById('legend-container');
                if (legend) {
                    legend.classList.remove('is-open');
                    document.getElementById('legend-toggle-btn')?.setAttribute('aria-expanded', 'false');
                }
                picker.classList.add('is-open');
                toggle.setAttribute('aria-expanded', 'true');
                // Keep menu inside the viewport (left chrome / narrow phones)
                try {
                    const panel = document.getElementById('region-panel');
                    if (panel) {
                        panel.classList.remove('is-viewport-clamped');
                        panel.style.left = '0px';
                        panel.style.right = 'auto';
                        panel.style.top = '';
                        panel.style.width = '';
                        const toggleRect = toggle.getBoundingClientRect();
                        let pan = panel.getBoundingClientRect();
                        const overflowLeft = pan.left < 8;
                        const overflowRight = pan.right > window.innerWidth - 8;
                        if (overflowLeft || overflowRight) {
                            // Fixed to viewport — absolute+right cluster still clips on some phones
                            const width = Math.min(220, window.innerWidth - 16);
                            let left = Math.min(Math.max(8, toggleRect.left), window.innerWidth - 8 - width);
                            panel.classList.add('is-viewport-clamped');
                            panel.style.position = 'fixed';
                            panel.style.left = `${left}px`;
                            panel.style.right = 'auto';
                            panel.style.top = `${toggleRect.bottom + 6}px`;
                            panel.style.width = `${width}px`;
                        }
                    }
                } catch (_) {}
            };

            toggle.addEventListener('click', (e) => {
                e.stopPropagation();
                if (picker.classList.contains('is-open')) closePicker();
                else openPicker();
            });
            picker.querySelectorAll('[data-region]').forEach((btn) => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    switchMapRegion(btn.getAttribute('data-region'));
                });
            });
            document.addEventListener('click', (e) => {
                if (!picker.contains(e.target)) closePicker();
            });
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') closePicker();
            });
        }

        function bindMapLegendToggle() {
            const wrap = document.getElementById('legend-container');
            const btn = document.getElementById('legend-toggle-btn');
            if (!wrap || !btn || btn.dataset.bound === '1') return;
            btn.dataset.bound = '1';
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                toggleLegend();
            });
            document.addEventListener('click', (e) => {
                if (!wrap.contains(e.target)) {
                    wrap.classList.remove('is-open');
                    btn.setAttribute('aria-expanded', 'false');
                }
            });
        }

        function toggleLegend() {
            const wrap = document.getElementById('legend-container');
            const btn = document.getElementById('legend-toggle-btn');
            if (!wrap) return;
            const regionPicker = document.getElementById('region-picker');
            if (regionPicker) {
                regionPicker.classList.remove('is-open');
                document.getElementById('region-toggle-btn')?.setAttribute('aria-expanded', 'false');
            }
            const open = wrap.classList.toggle('is-open');
            if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        }
        window.toggleLegend = toggleLegend;

        function bindMapColdStartControls() {
            const panel = document.getElementById('map-cold-start');
            if (!panel || panel.dataset.bound === '1') return;
            panel.dataset.bound = '1';
            panel.querySelectorAll('[data-region]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    switchMapRegion(btn.getAttribute('data-region') || 'GP');
                });
            });
            document.getElementById('map-retry-btn')?.addEventListener('click', () => window.location.reload());
        }

        window.addEventListener('load', async () => {
            const bootRegion = resolveMapRegion();
            bindMapRegionPicker();
            bindMapLegendToggle();
            bindMapColdStartControls();
            bindMapRegionGate();
            if (!bootRegion) {
                showMapRegionGate();
                return;
            }
            syncMapChromeRegion(bootRegion);
            try {
                await initDynamicMap();
                
                // Remove placeholder on success
                const placeholder = document.getElementById('map-placeholder');
                if(placeholder) {
                    placeholder.style.opacity = '0';
                    setTimeout(() => placeholder.style.display = 'none', 500);
                }
                const legend = document.getElementById('legend-container');
                if(legend) legend.style.display = 'block';
                const cold = document.getElementById('map-cold-start');
                if (cold) cold.classList.add('hidden');

            } catch (err) {
                // Soft fail: friendly panel + region picker (no hard redirect / crash loop)
                showMapColdStartPanel(err);
            }
        });

        async function fetchNetworkDB(region) {
            const pipelines = (typeof PIPELINE_SOURCES !== 'undefined' && PIPELINE_SOURCES) ? PIPELINE_SOURCES : {
                CLOUDFLARE: { url: "https://nexttrain-cache.enock.workers.dev/", useRootNode: false },
                GITHUB: { url: "https://nexttrain.co.za/data/", useRootNode: true },
                FIREBASE: { url: "https://metrorail-next-train-default-rtdb.firebaseio.com/", useRootNode: false }
            };
            const regions = (typeof REGIONS !== 'undefined' && REGIONS) ? REGIONS : {
                GP: { dbNode: 'schedules/gauteng.json', rootNode: 'full-database.json' },
                WC: { dbNode: 'schedules/westerncape.json', rootNode: 'full-database.json' },
                KZN: { dbNode: 'schedules/kzn.json', rootNode: 'full-database.json' },
                EC: { dbNode: 'schedules/easterncape.json', rootNode: 'full-database.json' }
            };
            const regionCfg = regions[region] || regions.GP;
            for (const key of ['CLOUDFLARE', 'GITHUB', 'FIREBASE']) {
                const src = pipelines[key];
                if (!src || !regionCfg) continue;
                const nodePath = src.useRootNode ? regionCfg.rootNode : regionCfg.dbNode;
                const sep = src.url.includes('?') ? '&' : '?';
                const url = src.url + nodePath + sep + 't=' + Date.now();
                try {
                    const controller = new AbortController();
                    const timer = setTimeout(() => controller.abort(), key === 'CLOUDFLARE' ? 8000 : 12000);
                    const resp = await fetch(url, { signal: controller.signal });
                    clearTimeout(timer);
                    if (!resp.ok) continue;
                    const data = await resp.json();
                    if (!data) continue;
                    try {
                        localStorage.setItem(`full_db_${region}`, JSON.stringify({ data, timestamp: Date.now() }));
                    } catch (e) {}
                    return data;
                } catch (e) { /* try next source */ }
            }
            return null;
        }

        // Guardian: Local DB extractor + network cold-start fallback
        async function fetchLocalDB(region) {
            const cacheKey = `full_db_${region}`;
            
            // 1. Try IndexedDB (V6.00.12+ Standard)
            try {
                const db = await new Promise((resolve, reject) => {
                    if (!window.indexedDB) reject();
                    const req = indexedDB.open('NextTrainDB', 1);
                    req.onerror = () => reject();
                    req.onupgradeneeded = (e) => {
                        const tempDb = e.target.result;
                        if (!tempDb.objectStoreNames.contains('SchedulesStore')) {
                            tempDb.createObjectStore('SchedulesStore');
                        }
                    };
                    req.onsuccess = (e) => resolve(e.target.result);
                });
                if (db && db.objectStoreNames.contains('SchedulesStore')) {
                    const data = await new Promise((resolve) => {
                        const tx = db.transaction('SchedulesStore', 'readonly');
                        const store = tx.objectStore('SchedulesStore');
                        const req = store.get(cacheKey);
                        req.onsuccess = () => resolve(req.result);
                        req.onerror = () => resolve(null);
                    });
                    if (data && data.data) return data.data;
                }
            } catch(e) { console.warn("IDB fetch failed, falling back to LocalStorage."); }
            
            // 2. Fallback to LocalStorage (Legacy Standard)
            try {
                const ls = localStorage.getItem(cacheKey);
                if (ls) {
                    const parsed = JSON.parse(ls);
                    return parsed.data ? parsed.data : parsed;
                }
            } catch(e) { console.warn("LS fetch failed."); }

            // 3. Cold-start: brand-new visitors have no cache — fetch from pipeline
            if (typeof navigator === 'undefined' || navigator.onLine !== false) {
                const net = await fetchNetworkDB(region);
                if (net) return net;
            }
            
            return null;
        }

        // Unwraps the database payload securely
        const unwrapDatabase = (db, region) => {
            if (!db) return null;
            let regionalData = {};
            if (region === 'GP' && db.gauteng) regionalData = db.gauteng;
            else if (region === 'WC' && db.westerncape) regionalData = db.westerncape;
            else if (region === 'KZN' && db.kzn) regionalData = db.kzn;
            else if (region === 'EC' && db.easterncape) regionalData = db.easterncape;
            else if (region === 'GP' && db.schedules && !db.gauteng) regionalData = db.schedules;
            return { ...db, ...regionalData };
        };

        function parseDisruptionsPayload(disrData) {
            const globalDisruptions = {};
            if (!disrData) return globalDisruptions;
            const now = Date.now();
            Object.keys(disrData).forEach((routeKey) => {
                const routeObj = disrData[routeKey];
                if (routeObj && typeof routeObj === 'object') {
                    Object.values(routeObj).forEach((d) => {
                        if (d && (!d.expiresAt || d.expiresAt > now)) {
                            const rid = d.routeId || routeKey;
                            if (!globalDisruptions[rid]) globalDisruptions[rid] = [];
                            globalDisruptions[rid].push(d);
                        }
                    });
                }
            });
            return globalDisruptions;
        }

        async function fetchLiveDisruptions() {
            try {
                const dynamicEndpoint = typeof DYNAMIC_BASE_URL !== 'undefined' ? DYNAMIC_BASE_URL : 'https://metrorail-next-train-default-rtdb.firebaseio.com/';
                const disrResp = await fetch(`${dynamicEndpoint}disruptions.json?t=${Date.now()}`);
                if (!disrResp.ok) return {};
                return parseDisruptionsPayload(await disrResp.json());
            } catch (e) {
                console.warn('Disruptions fetch failed.');
                return {};
            }
        }

        function disruptionPopupHtml(d) {
            const isCritical = d && d.tier === 'CRITICAL';
            const title = isCritical ? 'LINE SEVERED' : 'EXPECT DELAYS';
            const raw = String(d?.message || d?.longExplanation || 'Service warning on this section.')
                .replace(/<[^>]+>/g, ' ')
                .replace(/\s+/g, ' ')
                .trim()
                .slice(0, 280);
            const msg = raw.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
            return `<div class="text-left max-w-[220px]"><b class="text-xs">${title}</b><br><span class="text-[11px] leading-snug">${msg}</span></div>`;
        }

        function attachMapDisruptionPopup(layer, d) {
            if (!layer || !d) return layer;
            layer.bindPopup(disruptionPopupHtml(d), { maxWidth: 260 });
            return layer;
        }

        async function initDynamicMap() {
            if (typeof L === 'undefined') throw new Error("Leaflet Missing");
            if (typeof ROUTES === 'undefined') throw new Error("Config Missing");

            // Guardian: URL ?region= → this visit → saved app region. A bare map does not invent Gauteng.
            const currentRegion = resolveMapRegion();
            if (!currentRegion) return;
            syncMapChromeRegion(currentRegion);
            
            // Center map dynamically based on region
            let initLat = -26.00, initLon = 28.10, initZoom = 10;
            if (currentRegion === 'WC') {
                initLat = -33.95; initLon = 18.50; initZoom = 11;
            } else if (currentRegion === 'KZN') {
                initLat = -29.85; initLon = 30.95; initZoom = 11;
            } else if (currentRegion === 'EC') {
                initLat = -32.95; initLon = 27.75; initZoom = 11;
            }

            // SEO / deep-link station isolate: ?station= + optional lat/lon.
            function readStationFocusQuery() {
                try {
                    const q = new URLSearchParams(location.search);
                    const station = String(q.get('station') || '').trim();
                    // Number(null) and Number('') are 0, which is finite. A map
                    // opened without ?lat=&lon= was therefore centred on the
                    // Gulf of Guinea instead of the commuter's region.
                    const latParam = q.get('lat');
                    const lonParam = q.get('lon');
                    const lat = latParam == null || String(latParam).trim() === '' ? NaN : Number(latParam);
                    const lon = lonParam == null || String(lonParam).trim() === '' ? NaN : Number(lonParam);
                    return {
                        station,
                        lat: Number.isFinite(lat) ? lat : null,
                        lon: Number.isFinite(lon) ? lon : null,
                    };
                } catch (_) {
                    return { station: '', lat: null, lon: null };
                }
            }
            function readRouteFocusQuery() {
                try {
                    return String(new URLSearchParams(location.search).get('route') || '').trim();
                } catch (_) {
                    return '';
                }
            }
            function readLinesAllQuery() {
                try {
                    return new URLSearchParams(location.search).get('lines') === 'all';
                } catch (_) {
                    return false;
                }
            }
            function readLegendOpenQuery() {
                try {
                    const q = new URLSearchParams(location.search);
                    if (q.get('embed') === '1') return false;
                    return q.get('legend') === 'open';
                } catch (_) {
                    return false;
                }
            }
            function readListedLinesQuery() {
                try {
                    const raw = String(new URLSearchParams(location.search).get('lines') || '').trim();
                    if (!raw || raw === 'all') return [];
                    return raw.split(',').map((id) => id.trim()).filter(Boolean);
                } catch (_) {
                    return [];
                }
            }
            const stationFocusQuery = readStationFocusQuery();
            const routeFocusId = readRouteFocusQuery();
            const showAllLines = readLinesAllQuery();
            const listedLineIds = readListedLinesQuery();
            const stationFocusZoom = 16;
            if (stationFocusQuery.station) {
                try { document.documentElement.classList.add('nt-map-station-focus'); } catch (_) {}
            }

            // Guardian UX: Disabled Leaflet's rigid zoom control for horizontal bar layout
            const mapStartLat = (stationFocusQuery.lat != null) ? stationFocusQuery.lat : initLat;
            const mapStartLon = (stationFocusQuery.lon != null) ? stationFocusQuery.lon : initLon;
            const mapStartZoom = (stationFocusQuery.lat != null && stationFocusQuery.lon != null)
                ? stationFocusZoom
                : initZoom;
            const map = L.map('map', { zoomControl: false }).setView([mapStartLat, mapStartLon], mapStartZoom);
            map.on('click', function () {
                try {
                    (window.parent || window).postMessage({ type: 'nt-map-close-tracking' }, '*');
                } catch (_) {}
            });
            map.createPane('nt-stations');
            const stationPane = map.getPane('nt-stations');
            if (stationPane) stationPane.style.zIndex = 450;
            map.createPane('nt-track-edit');
            const trackEditPane = map.getPane('nt-track-edit');
            if (trackEditPane) trackEditPane.style.zIndex = 460; 
            
            // Guardian UX: "Midnight Blue" unified tile layer
            // CSS filter (.dark .leaflet-tile-pane) flips this strictly in dark mode
            const voyagerTiles = (typeof window.ntCartoVoyagerUrl === 'function')
                ? window.ntCartoVoyagerUrl()
                : 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';
            
            const tileLayer = L.tileLayer(voyagerTiles, {
                attribution: '&copy; OpenStreetMap &copy; CARTO',
                subdomains: 'abcd',
                maxZoom: 19
            }).addTo(map);

            // Fetch schedule DB, live disruptions, and OSM tracks in parallel
            const dbPromise = fetchLocalDB(currentRegion);
            const disruptionsPromise = fetchLiveDisruptions();
            const tracksPromise = loadRailTrackBundle(currentRegion);

            const rawDb = await dbPromise;
            if (!rawDb) throw new Error("No Local Database Cached");
            const mergedDb = unwrapDatabase(rawDb, currentRegion);

            let globalDisruptions = {};

            // --- DYNAMIC ROUTE & STATION EXTRACTOR ---
            const colorMap = {
                'text-[#937e3b]': '#937e3b',
                'text-[#ec008c]': '#ec008c',
                'text-[#f58220]': '#f58220',
                'text-[#f5821f]': '#f5821f',
                'text-[#00b9f1]': '#00b9f1',
                'text-[#0071bb]': '#0071bb',
                'text-[#ed262e]': '#ed262e',
                'text-[#ee1a24]': '#ee1a24',
                'text-[#ee2f33]': '#ee2f33',
                'text-[#036630]': '#036630',
                'text-[#00a651]': '#00a651',
                'text-[#00a650]': '#00a650',
                'text-[#a9cf41]': '#a9cf41',
                'text-[#a6ce38]': '#a6ce38',
                'text-[#8f5644]': '#8f5644',
                'text-[#00b9f3]': '#00b9f3',
                'text-[#2d88c7]': '#2d88c7',
                'text-[#fad561]': '#fad561',
                'text-[#0abcf2]': '#0abcf2',
                'text-[#6f2729]': '#6f2729',
                'text-yellow-500': '#eab308',
                'text-green-500': '#22c55e',
                'text-lime-500': '#84cc16',
                'text-orange-500': '#f97316',
                'text-purple-500': '#a855f7',
                'text-indigo-500': '#6366f1',
                'text-blue-500': '#3b82f6',
                'text-yellow-600': '#ca8a04',
                'text-red-500': '#ef4444'
            };
            /** Prefer the route's own hex so GPS lines never fall back to grey when the class string drifts. */
            function routeLineColor(colorClass) {
                const key = String(colorClass || '').trim();
                if (!key) return '#9ca3af';
                if (colorMap[key]) return colorMap[key];
                const hex = key.match(/#([0-9a-fA-F]{6})\b/i);
                if (hex) return `#${hex[1]}`;
                for (const [mapKey, value] of Object.entries(colorMap)) {
                    if (key.includes(mapKey)) return value;
                }
                return '#9ca3af';
            }

            const globalStations = {}; // { name: {lat, lon, origName, routes: Set()} } — active boarding stops only
            const geometryStations = {}; // coords for inactive / ghost stops used only in disruption paths
            const drawnRoutes = []; // { routeId, name, color, isActive, coords: [], validStops: [] }

            function isGhostStationName(name) {
                const idx = (typeof window !== 'undefined' && window.GHOST_STATION_INDEX)
                    ? window.GHOST_STATION_INDEX
                    : null;
                return !!(idx && name && idx[name]);
            }
            const hubs = new Set();
            const ends = new Set();
            let selectedRouteId = null;
            let networkBounds = null;
            // Legend pick hides other corridors. Do not paint the shared line back over that.
            let userFilteredRail = false;

            function escapeMapHtml(s) {
                return String(s || '').replace(/[&<>"']/g, (c) => ({
                    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
                }[c]));
            }

            function commuterMapStationName(raw) {
                const cleaned = String(raw || '').replace(/\s+STATION$/i, '').replace(/\s+/g, ' ').trim();
                const key = cleaned.toUpperCase();
                if (key === 'PRETORIA-N' || key === 'PRETORIA N' || key === 'PRETORIA NORTH') return 'PRETORIA NORTH';
                if (key === 'PRETORIA WES' || key === 'PRETORIA WEST') return 'PRETORIA WEST';
                if (key === 'WALTOO' || key === 'WALTLOO') return 'Waltloo';
                return cleaned;
            }

            function stationPopupHtml(origName, routeSet, routes) {
                const title = escapeMapHtml(commuterMapStationName(origName));
                const ids = routeSet instanceof Set ? [...routeSet] : [...(routeSet || [])];
                const rows = [];
                const seen = new Set();
                (routes || []).forEach((item) => {
                    if (!item || !ids.includes(item.routeId) || seen.has(item.routeId)) return;
                    seen.add(item.routeId);
                    const label = escapeMapHtml(String(item.name || item.routeId));
                    const color = item.color || '#64748b';
                    rows.push(`<div class="map-popup-route"><span class="map-popup-swatch" style="background:${color}"></span>${label}</div>`);
                });
                ids.forEach((rid) => {
                    if (seen.has(rid)) return;
                    rows.push(`<div class="map-popup-route"><span class="map-popup-swatch" style="background:#64748b"></span>${escapeMapHtml(rid)}</div>`);
                });
                const list = rows.length ? `<div class="map-popup-routes">${rows.join('')}</div>` : '';
                const pretty = title.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
                return `<div class="map-popup-station nt-map-card"><p class="nt-map-card-kicker">Stop</p><p class="nt-map-card-title map-popup-name">${pretty}</p>${list}</div>`;
            }

            function stopsAreAdjacent(stops, a, b) {
                const names = (stops || []).map((s) => s.name);
                for (let i = 0; i < names.length - 1; i++) {
                    if ((names[i] === a && names[i + 1] === b) || (names[i] === b && names[i + 1] === a)) return true;
                }
                return false;
            }

            /** Official corridor: Koeberg Rd → Maitland → Mutual. */
            function ensureMaitlandMutualAdjacency(validStops, routeCoords) {
                const mai = STATION_COORDINATES.MAITLAND;
                const mut = STATION_COORDINATES.MUTUAL;
                if (!mai || !mut || !validStops.length) return;
                if (stopsAreAdjacent(validStops, 'MAITLAND', 'MUTUAL')) return;
                const names = validStops.map((s) => s.name);
                const iMut = names.indexOf('MUTUAL');
                const iMai = names.indexOf('MAITLAND');
                const insertAt = (idx, name, coord) => {
                    // Geometry only. No Cape Flats train calls at Mutual, so letting
                    // this stand as a served stop made Mutual's popup claim the
                    // Cape Town <-> Retreat route.
                    validStops.splice(idx, 0, { name, lat: coord[0], lon: coord[1], inactive: true, servedTrains: 0 });
                    routeCoords.splice(idx, 0, coord);
                    if (!globalStations[name]) {
                        globalStations[name] = { lat: coord[0], lon: coord[1], origName: name, routes: new Set() };
                    }
                };
                const prevIsEastBranch = (idx) => {
                    const prev = names[idx - 1];
                    return prev === 'LANGA' || prev === 'BONTEHEUWEL' || prev === 'NDABENI' || prev === 'PINELANDS';
                };
                if (iMut >= 0 && iMai < 0) {
                    // Nolungile (and the Northern Line) already sit on Esplanade /
                    // Ysterplaat. Inserting Maitland here pulls the line south of
                    // the N1 and misses the Ysterplaat top alignment.
                    if (names.includes('YSTERPLAAT') || names.includes('ESPLANADE')) return;
                    insertAt(prevIsEastBranch(iMut) ? iMut + 1 : iMut, 'MAITLAND', mai);
                } else if (iMai >= 0 && iMut < 0) {
                    insertAt(iMai + 1, 'MUTUAL', mut);
                }
            }

            /** Paint order is the official station list, never sheet-row scramble. */
            function applyCanonicalStationOrder(routeId, validStops, routeCoords, namesOverride) {
                const names = (Array.isArray(namesOverride) && namesOverride.length >= 2)
                    ? namesOverride
                    : STATIC_ROUTE_PATHS[routeId];
                const fillMissing = Array.isArray(namesOverride) && namesOverride.length >= 2;
                if (!names || names.length < 2) return { validStops, routeCoords };
                const byName = new Map();
                for (const s of validStops || []) {
                    if (s?.name && Number.isFinite(s.lat) && Number.isFinite(s.lon)) byName.set(s.name, s);
                }
                const ordered = [];
                for (const rawName of names) {
                    const name = String(rawName || '').replace(/ STATION$/i, '').trim().toUpperCase();
                    if (!name) continue;
                    let s = byName.get(name);
                    if (!s && fillMissing && STATION_COORDINATES[name]) {
                        const c = STATION_COORDINATES[name];
                        s = { name, lat: c[0], lon: c[1], inactive: false };
                    }
                    if (!s && fillMissing && globalStations[name]) {
                        s = { name, lat: globalStations[name].lat, lon: globalStations[name].lon, inactive: false };
                    }
                    if (!s) continue;
                    ordered.push({ name: s.name, lat: s.lat, lon: s.lon, inactive: !!s.inactive, servedTrains: s.servedTrains });
                    if (s.inactive) {
                        geometryStations[s.name] = { lat: s.lat, lon: s.lon };
                        continue;
                    }
                    if (!globalStations[s.name]) {
                        globalStations[s.name] = { lat: s.lat, lon: s.lon, origName: s.name, routes: new Set() };
                    }
                    globalStations[s.name].routes.add(routeId);
                }
                if (ordered.length < 2) return { validStops, routeCoords };
                return {
                    validStops: ordered,
                    routeCoords: ordered.map((s) => [s.lat, s.lon])
                };
            }

            /** Leaflet only: one gold LineString becomes two selectable lines at Duff's Road. */
            function splitKznNorthMapRoutes() {
                const i = drawnRoutes.findIndex((r) => r.routeId === 'kzn-bridgecity');
                if (i < 0) return;
                const src = drawnRoutes[i];
                const pool = [...(src.sheetStops || []), ...(src.validStops || [])];
                const bridgeStops = namedRouteStops({ validStops: pool }, KZN_BRIDGE_CITY_MAIN);
                const kwaStops = namedRouteStops({ validStops: pool }, KZN_KWAMASHU_MAIN);
                if (bridgeStops.length >= 2) {
                    src.validStops = bridgeStops;
                    src.coords = bridgeStops.map((s) => [s.lat, s.lon]);
                }
                src.destB = 'BRIDGE CITY';
                src.bakeId = 'kzn-bridgecity';
                src.name = 'Berea Road <-> Bridge City';
                ends.add('BRIDGE CITY');
                if (kwaStops.length < 2) return;
                drawnRoutes.splice(i + 1, 0, {
                    routeId: KZN_MAP_KWAMASHU_ID,
                    bakeId: 'kzn-bridgecity',
                    name: 'Berea Road <-> KwaMashu',
                    color: src.color,
                    isActive: src.isActive,
                    region: src.region,
                    trainCount: src.trainCount,
                    destB: 'KWAMASHU',
                    coords: kwaStops.map((s) => [s.lat, s.lon]),
                    validStops: kwaStops,
                    sheetStops: src.sheetStops
                });
                ends.add('KWAMASHU');
                const bridgeSet = new Set(KZN_BRIDGE_CITY_MAIN);
                const kwaSet = new Set(KZN_KWAMASHU_MAIN);
                [...KZN_BRIDGE_CITY_MAIN, ...KZN_KWAMASHU_MAIN].forEach((name) => {
                    const data = globalStations[name];
                    if (!data || !data.routes) return;
                    if (bridgeSet.has(name)) data.routes.add('kzn-bridgecity');
                    else data.routes.delete('kzn-bridgecity');
                    if (kwaSet.has(name)) data.routes.add(KZN_MAP_KWAMASHU_ID);
                    else data.routes.delete(KZN_MAP_KWAMASHU_ID);
                });
            }

            Object.values(ROUTES).forEach(route => {
                if (route.region !== currentRegion || route.id === 'special_event') return;

                // Track Hubs and Terminals to size markers properly later
                const routeEnds = new Set();
                if (route.destA) {
                    const endA = route.destA.replace(/ STATION/gi, '').trim().toUpperCase();
                    ends.add(endA);
                    routeEnds.add(endA);
                }
                if (route.destB) {
                    const endB = route.destB.replace(/ STATION/gi, '').trim().toUpperCase();
                    ends.add(endB);
                    routeEnds.add(endB);
                }
                if (route.transferStation) hubs.add(route.transferStation.replace(/ STATION/gi, '').trim().toUpperCase());
                if (route.relayStation) hubs.add(route.relayStation.replace(/ STATION/gi, '').trim().toUpperCase());

                let sheetKey = route.sheetKeys.weekday_to_a;
                let sheetData = mergedDb[sheetKey];
                
                if (!sheetData) {
                    sheetKey = route.sheetKeys.weekday_to_b;
                    sheetData = mergedDb[sheetKey];
                }

                let routeCoords = [];
                let validStops = [];
                let extractedDynamically = false;
                const sheetTrainKeys = new Set();

                if (sheetData && Array.isArray(sheetData)) {
                    let stationKey = 'STATION';
                    let coordKey = 'COORDINATES';
                    let startIndex = 0;

                    // 🛡️ GUARDIAN FIX: Universal Format Detector
                    let foundHeader = false;
                    for (let i = 0; i < Math.min(sheetData.length, 5); i++) {
                        const row = sheetData[i];
                        for (const k of Object.keys(row)) {
                            if (String(row[k]).toUpperCase().trim() === 'STATION') {
                                stationKey = k;
                                foundHeader = true;
                                for (const ck of Object.keys(row)) {
                                    if (String(row[ck]).toUpperCase().trim() === 'COORDINATES') coordKey = ck;
                                }
                                startIndex = i + 1; // Start AFTER the detected header row
                                break;
                            }
                        }
                        if (foundHeader) break;
                    }

                    for (let i = startIndex; i < sheetData.length; i++) {
                        const row = sheetData[i];
                        if (!row || !row[stationKey]) continue;
                        
                        const sNameOrig = String(row[stationKey]).trim();
                        if (sNameOrig.toLowerCase().includes('last updated') || sNameOrig.toLowerCase().includes('inter-station')) continue;

                        const trainKeys = Object.keys(row).filter(k => k !== stationKey && k !== coordKey && k !== 'KM_MARK' && k !== 'row_index');
                        trainKeys.forEach(k => sheetTrainKeys.add(k));
                        const servedTrains = trainKeys.filter(k => row[k] && String(row[k]).trim() !== "" && String(row[k]).trim() !== "-").length;

                        const sName = sNameOrig.replace(/ STATION/gi, '').toUpperCase();
                        if (sName === 'VARIANT') continue;
                        // A blank terminus row still belongs on this route. Live
                        // Pretoria-Irene sheets lost the Irene times, and the
                        // line filter then hid Irene while Kempton still showed it.
                        const hasData = servedTrains > 0 || routeEnds.has(sName);

                        let lat = null, lon = null;
                        // Station pins stay on the config dictionary. A sheet
                        // COORDINATES cell that was moved off that pin does not
                        // move the marker. The rail line is painted separately.
                        const dictPin = STATION_COORDINATES[sName];
                        if (dictPin) {
                            lat = dictPin[0];
                            lon = dictPin[1];
                        } else {
                            const cVal = row[coordKey];
                            if (cVal) {
                                const parts = String(cVal).split(',').map(s => parseFloat(s.trim()));
                                if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
                                    lat = parts[0]; lon = parts[1];
                                }
                            }
                        }
                        if (lat === null && globalStations[sName]) {
                            lat = globalStations[sName].lat;
                            lon = globalStations[sName].lon;
                        }

                        if (lat !== null && lon !== null) {
                            routeCoords.push([lat, lon]);
                            validStops.push({ name: sName, lat: lat, lon: lon, inactive: !hasData, servedTrains });
                            if (hasData) {
                                if (!globalStations[sName]) {
                                    globalStations[sName] = { lat, lon, origName: sNameOrig, routes: new Set() };
                                }
                                globalStations[sName].routes.add(route.id);
                            } else {
                                geometryStations[sName] = { lat, lon };
                            }
                        }
                    }
                    
                    if (routeCoords.length > 1) {
                        extractedDynamically = true;
                    }
                }

                // 🛡️ GUARDIAN HYBRID FALLBACK: Force static definitions
                if (!extractedDynamically) {
                    routeCoords = [];
                    validStops = [];
                    if (STATIC_ROUTE_PATHS[route.id]) {
                        STATIC_ROUTE_PATHS[route.id].forEach(sName => {
                            let lat = null, lon = null;
                            if (STATION_COORDINATES[sName]) {
                                lat = STATION_COORDINATES[sName][0];
                                lon = STATION_COORDINATES[sName][1];
                            } else if (globalStations[sName]) {
                                lat = globalStations[sName].lat;
                                lon = globalStations[sName].lon;
                            }

                            if (lat !== null && lon !== null) {
                                const alreadyLive = !!globalStations[sName];
                                const ghostOnly = isGhostStationName(sName) && !alreadyLive;
                                routeCoords.push([lat, lon]);
                                validStops.push({ name: sName, lat: lat, lon: lon, inactive: ghostOnly });
                                if (ghostOnly) {
                                    geometryStations[sName] = { lat, lon };
                                } else {
                                    if (!globalStations[sName]) {
                                        globalStations[sName] = { lat, lon, origName: sName, routes: new Set() };
                                    }
                                    globalStations[sName].routes.add(route.id);
                                }
                            }
                        });
                    }
                }

                if (currentRegion === 'WC') ensureMaitlandMutualAdjacency(validStops, routeCoords);
                const sheetStops = validStops.slice();
                ({ validStops, routeCoords } = applyCanonicalStationOrder(route.id, validStops, routeCoords));

                if (routeCoords.length > 1) {
                     drawnRoutes.push({
                         routeId: route.id,
                         name: route.name.replace(/\s*<->\s*/g, ' <-> '),
                         color: routeLineColor(route.colorClass),
                         isActive: route.isActive,
                         region: route.region,
                         trainCount: sheetTrainKeys.size,
                         destB: route.destB,
                         coords: routeCoords,
                         validStops: validStops,
                         sheetStops: sheetStops
                     });
                }
            });

            splitKznNorthMapRoutes();

            if (currentRegion === 'WC' && !drawnRoutes.some((r) => stopsAreAdjacent(r.validStops, 'MAITLAND', 'MUTUAL'))) {
                const mai = STATION_COORDINATES.MAITLAND;
                const mut = STATION_COORDINATES.MUTUAL;
                if (mai && mut) {
                    drawnRoutes.push({
                        routeId: 'wc-maitland-mutual',
                        name: 'Maitland <-> Mutual',
                        color: '#00a650',
                        isActive: true,
                        coords: [mai, mut],
                        validStops: [
                            { name: 'MAITLAND', lat: mai[0], lon: mai[1] },
                            { name: 'MUTUAL', lat: mut[0], lon: mut[1] }
                        ]
                    });
                }
            }

            // 🛡️ GUARDIAN UX FIX: Empty Map Warning
            if (drawnRoutes.length === 0) {
                const warningBox = document.getElementById('empty-map-warning');
                if (warningBox) warningBox.classList.remove('hidden');
                return; // Stop drawing Leaflet elements
            }

            // --- OSM TRACK GEOMETRY (cached GeoJSON + live graph smooth) ---
            // © OpenStreetMap contributors — baked offline via scripts/build-rail-tracks.mjs
            const overlayGroup = L.layerGroup().addTo(map);
            const emptyTracks = { byId: new Map(), goldById: new Map(), graph: null, stationOrderById: new Map() };
            let liveTrackBundle = emptyTracks;
            let mapOperatorAuthed = false;

            function applyGoldStationOrders(trackBundle) {
                const orders = trackBundle?.stationOrderById;
                if (!orders || !orders.size) return;
                drawnRoutes.forEach((r) => {
                    if (isKznNorthMapLine(r.routeId)) return;
                    const names = orders.get(r.routeId);
                    if (!names || names.length < 2) return;
                    const pool = [...(r.sheetStops || []), ...(r.validStops || [])];
                    const next = applyCanonicalStationOrder(r.routeId, pool, r.coords, names);
                    if (!next.validStops || next.validStops.length < 2) return;
                    r.validStops = next.validStops;
                    r.coords = next.routeCoords;
                });
            }

            function paintRouteLines(trackBundle) {
                drawnRoutes.forEach((r) => {
                    const isLive = r.isActive;
                    const lineCoords = resolveRouteLatLngs(r, trackBundle);
                    r.trackCoords = lineCoords;
                    const lineStyle = {
                        color: r.color,
                        weight: isLive ? 4 : 3,
                        opacity: isLive ? 0.9 : 0.35,
                        dashArray: isLive ? null : '8, 12',
                        lineCap: 'round',
                        lineJoin: 'round',
                        smoothFactor: 1
                    };
                    const routeTitle = String(r.name || '').replace(/<[^>]+>/g, '');
                    const popupHtml = `<div class="nt-map-card"><p class="nt-map-card-kicker">Route</p><p class="nt-map-card-title">${routeTitle}</p><p class="nt-map-card-meta">${isLive ? 'Active service' : 'Launching soon'}</p></div>`;
                    if (r._polyline) map.removeLayer(r._polyline);
                    if (r._hitPolyline) map.removeLayer(r._hitPolyline);
                    r._polyline = L.polyline(lineCoords, lineStyle);
                    r._hitPolyline = L.polyline(lineCoords, {
                        color: r.color,
                        weight: 18,
                        opacity: 0,
                        lineCap: 'round',
                        lineJoin: 'round',
                        interactive: true
                    });
                    if (!selectedRouteId || r.routeId === selectedRouteId) {
                        r._hitPolyline.addTo(map);
                        r._polyline.addTo(map);
                    }
                    r._polyline.bindPopup(popupHtml, { maxWidth: 260, className: 'nt-map-popup' });
                    r._hitPolyline.bindPopup(popupHtml, { maxWidth: 260, className: 'nt-map-popup' });
                    if (r._spurPolyline) {
                        map.removeLayer(r._spurPolyline);
                        r._spurPolyline = null;
                    }
                    if (r._hitSpurPolyline) {
                        map.removeLayer(r._hitSpurPolyline);
                        r._hitSpurPolyline = null;
                    }
                    const spurCoords = resolveNoluKapteinsklipSpurLatLngs(r, trackBundle);
                    if (spurCoords && spurCoords.length > 1) {
                        r._spurPolyline = L.polyline(spurCoords, lineStyle);
                        r._hitSpurPolyline = L.polyline(spurCoords, {
                            color: r.color,
                            weight: 18,
                            opacity: 0,
                            lineCap: 'round',
                            lineJoin: 'round',
                            interactive: true
                        });
                        if (!selectedRouteId || r.routeId === selectedRouteId) {
                            r._hitSpurPolyline.addTo(map);
                            r._spurPolyline.addTo(map);
                        }
                        r._spurPolyline.bindPopup(popupHtml, { maxWidth: 260, className: 'nt-map-popup' });
                        r._hitSpurPolyline.bindPopup(popupHtml, { maxWidth: 260, className: 'nt-map-popup' });
                    }
                });
                const bounds = L.latLngBounds([]);
                drawnRoutes.forEach((r) => {
                    [r._polyline, r._spurPolyline].forEach((layer) => {
                        if (!layer || !layer.getBounds) return;
                        try { bounds.extend(layer.getBounds()); } catch (_) {}
                    });
                });
                networkBounds = bounds.isValid() ? bounds : null;
            }

            function paintDisruptionOverlays(trackBundle, disruptions) {
                overlayGroup.clearLayers();
                const drawnIncidentIds = new Set();

                drawnRoutes.forEach((routeObj) => {
                    if (selectedRouteId && routeObj.routeId !== selectedRouteId) return;
                    const lineOnMap = !routeObj._polyline || map.hasLayer(routeObj._polyline);
                    if (!lineOnMap) return;
                    Object.values(disruptions || {}).flat().forEach((d) => {
                        if (!d || drawnIncidentIds.has(d.id + '_' + routeObj.routeId)) return;
                        const mapDay = (typeof window !== 'undefined' && window.currentDayType) || 'weekday';
                        const mapTime = (typeof window !== 'undefined' && window.currentTime) || '';
                        if (typeof window.disruptionAppliesToDayAndTime === 'function'
                            && !window.disruptionAppliesToDayAndTime(d, mapDay, mapTime)) {
                            return;
                        }
                        const isCritical = d.tier === 'CRITICAL';
                        if (isCritical && !(typeof window.disruptionShowsCancelledOnMap === 'function'
                            ? window.disruptionShowsCancelledOnMap(d)
                            : d.showCancelledOnMap === true)) {
                            return;
                        }
                        const color = isCritical ? '#ef4444' : '#eab308';
                        const currentValidStops = routeObj.validStops;
                        const trackPath = (routeObj.trackCoords && routeObj.trackCoords.length > 1)
                            ? routeObj.trackCoords
                            : routeObj.coords;
                        if (!trackPath || trackPath.length < 1) return;

                        const iconHtml = `<div class="flex items-center justify-center rounded-full shadow-md border-2 border-white" style="width: 22px; height: 22px; background-color: ${color};"><span class="text-[11px] text-white font-black">${isCritical ? '✕' : '!'}</span></div>`;
                        const alertIcon = L.divIcon({ className: 'custom-map-dot z-50', html: iconHtml, iconSize: [22, 22], iconAnchor: [11, 11] });

                        const addWarning = (latlng, tooltipHtml, tooltipOpts) => {
                            const marker = L.marker(latlng, { icon: alertIcon, interactive: true });
                            attachMapDisruptionPopup(marker, d);
                            if (tooltipHtml) marker.bindTooltip(tooltipHtml, tooltipOpts);
                            marker.addTo(overlayGroup);
                            return marker;
                        };
                        const addDash = (latlngs) => {
                            const line = L.polyline(latlngs, {
                                color, weight: 10, opacity: 0.8, dashArray: '10, 12', lineCap: 'round', lineJoin: 'round', className: 'disruption-line-overlay'
                            });
                            attachMapDisruptionPopup(line, d);
                            line.addTo(overlayGroup);
                            return line;
                        };

                        if (!d.stations || d.stations.length === 0) {
                            if (d.routeId === routeObj.routeId) {
                                drawnIncidentIds.add(d.id + '_' + routeObj.routeId);
                                addDash(trackPath);
                                const startIdx = 0;
                                const endIdx = trackPath.length - 1;
                                addWarning(trackPath[startIdx]);
                                addWarning(trackPath[endIdx]);
                                const midIndexExact = (startIdx + endIdx) / 2;
                                let midLat = 0, midLon = 0;
                                if (midIndexExact % 1 === 0) {
                                    midLat = trackPath[midIndexExact][0];
                                    midLon = trackPath[midIndexExact][1];
                                } else {
                                    const f = Math.floor(midIndexExact);
                                    const c = Math.ceil(midIndexExact);
                                    midLat = (trackPath[f][0] + trackPath[c][0]) / 2;
                                    midLon = (trackPath[f][1] + trackPath[c][1]) / 2;
                                }
                                addWarning([midLat, midLon], `<b>${isCritical ? 'LINE SEVERED' : 'EXPECT DELAYS'}</b>`, {
                                    permanent: true, direction: 'center', className: 'font-bold text-[10px] text-gray-900 z-50 tooltip-dynamic tooltip-halo'
                                });
                            }
                        } else {
                            const normStations = d.stations.map((s) => s.replace(/ STATION/gi, '').trim().toUpperCase());
                            const resolvePathStop = (normName) => {
                                const live = (currentValidStops || []).find((s) => s.name === normName);
                                if (live) return live;
                                const geo = geometryStations[normName];
                                if (geo && Number.isFinite(geo.lat) && Number.isFinite(geo.lon)) {
                                    return { name: normName, lat: geo.lat, lon: geo.lon };
                                }
                                const gs = globalStations[normName];
                                if (gs && Number.isFinite(gs.lat) && Number.isFinite(gs.lon)) {
                                    return { name: normName, lat: gs.lat, lon: gs.lon };
                                }
                                const dict = STATION_COORDINATES[normName];
                                if (dict) return { name: normName, lat: dict[0], lon: dict[1] };
                                return null;
                            };

                            if (normStations.length >= 2) {
                                const s1 = resolvePathStop(normStations[0]);
                                const s2 = resolvePathStop(normStations[1]);
                                const nearPath = (stop) => {
                                    if (!stop || !Number.isFinite(stop.lat) || !Number.isFinite(stop.lon)) return false;
                                    const i = nearestPathIndex(trackPath, stop.lat, stop.lon);
                                    if (i < 0) return false;
                                    const dLat = trackPath[i][0] - stop.lat;
                                    const dLon = trackPath[i][1] - stop.lon;
                                    return (dLat * dLat + dLon * dLon) <= 0.0004;
                                };
                                if (s1 && s2 && nearPath(s1) && nearPath(s2)) {
                                    drawnIncidentIds.add(d.id + '_' + routeObj.routeId);
                                    const i1 = nearestPathIndex(trackPath, s1.lat, s1.lon);
                                    const i2 = nearestPathIndex(trackPath, s2.lat, s2.lon);
                                    if (i1 < 0 || i2 < 0) return;
                                    const start = Math.min(i1, i2);
                                    const end = Math.max(i1, i2);
                                    const segment = trackPath.slice(start, end + 1);
                                    if (segment.length < 2) return;

                                    addDash(segment);
                                    addWarning(trackPath[start]);
                                    addWarning(trackPath[end]);
                                    const midPt = trackPath[Math.floor((start + end) / 2)];
                                    if (midPt) {
                                        addWarning(midPt, `<b>${isCritical ? 'LINE SEVERED' : 'EXPECT DELAYS'}</b>`, {
                                            permanent: true, direction: 'center', className: 'font-bold text-[10px] text-gray-900 z-50 tooltip-dynamic tooltip-halo'
                                        });
                                    }
                                }
                            } else if (normStations.length === 1) {
                                const names = (currentValidStops || []).map((s) => s.name);
                                if (names.includes(normStations[0])) {
                                    const s1 = resolvePathStop(normStations[0]);
                                    if (!s1) return;
                                    drawnIncidentIds.add(d.id + '_' + routeObj.routeId);
                                    addWarning([s1.lat, s1.lon], `<b>${isCritical ? 'STATION INCIDENT' : 'STATION DELAYS'}</b>`, {
                                        permanent: true, direction: 'top', offset: [0, -12], className: 'font-bold text-[10px] text-gray-900 z-50 tooltip-dynamic tooltip-halo'
                                    });
                                }
                            }
                        }
                    });
                });
            }

            // Phase 1: station-chord overlays as soon as coords exist
            paintRouteLines(emptyTracks);

            const [disruptionData, trackBundle] = await Promise.all([
                disruptionsPromise.then((d) => {
                    globalDisruptions = d || {};
                    paintDisruptionOverlays(emptyTracks, globalDisruptions);
                    return globalDisruptions;
                }),
                tracksPromise
            ]);
            globalDisruptions = disruptionData || {};

            // Phase 2: refine polylines onto OSM tracks, then redraw warnings
            liveTrackBundle = trackBundle || emptyTracks;
            applyGoldStationOrders(liveTrackBundle);
            paintRouteLines(liveTrackBundle);
            paintDisruptionOverlays(liveTrackBundle, globalDisruptions);

            // --- PHASE 8: COMMUTER DELAY REPORT PINS (recent, by station) ---
            try {
                const drEndpoint = typeof DYNAMIC_BASE_URL !== 'undefined' ? DYNAMIC_BASE_URL : 'https://metrorail-next-train-default-rtdb.firebaseio.com/';
                const drResp = await fetch(`${drEndpoint}delay_reports.json?t=${Date.now()}`);
                if (drResp.ok) {
                    const drData = await drResp.json();
                    const cut = Date.now() - (3 * 60 * 60 * 1000);
                    const reportIcon = L.divIcon({
                        className: 'delay-report-pin',
                        html: '<div style="width:14px;height:14px;border-radius:9999px;background:#f59e0b;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35)"></div>',
                        iconSize: [14, 14],
                        iconAnchor: [7, 7]
                    });
                    if (drData && typeof drData === 'object') {
                        Object.values(drData).forEach((r) => {
                            if (!r || r.status === 'closed' || (r.timestamp || 0) < cut) return;
                            const raw = (r.station || '').toString().trim();
                            if (!raw) return;
                            const variants = [
                                raw.toUpperCase(),
                                raw.toUpperCase().replace(/ STATION$/i, '') + ' STATION',
                                raw.toUpperCase().replace(/ STATION$/i, '')
                            ];
                            let coords = null;
                            for (const key of variants) {
                                if (STATION_COORDINATES[key]) { coords = STATION_COORDINATES[key]; break; }
                                const found = Object.keys(STATION_COORDINATES).find(k => k.replace(/ STATION$/i, '') === key.replace(/ STATION$/i, ''));
                                if (found) { coords = STATION_COORDINATES[found]; break; }
                            }
                            if (!coords) return;
                            const sev = (r.severity || 'moderate').toUpperCase();
                            L.marker(coords, { icon: reportIcon })
                                .bindPopup(`<b class="text-xs">Commuter delay report</b><br><span class="text-[11px]">${sev}${r.note ? ' — ' + String(r.note).slice(0, 80).replace(/</g, '') : ''}</span>`)
                                .addTo(map);
                        });
                    }
                }
            } catch (e) { /* non-fatal */ }

            const stationLayerItems = [];

            function raiseStationMarkers() {
                stationLayerItems.forEach((s) => {
                    if (s.hit && map.hasLayer(s.hit) && typeof s.hit.bringToFront === 'function') {
                        s.hit.bringToFront();
                    }
                    if (s.marker && map.hasLayer(s.marker) && typeof s.marker.bringToFront === 'function') {
                        s.marker.bringToFront();
                    }
                });
            }

            function syncLineFilterChrome() {
                const filtered = !!selectedRouteId;
                document.getElementById('map-top-controls')?.classList.toggle('is-line-filtered', filtered);
                document.querySelectorAll('#legend-content .legend-item[data-route-id]').forEach((btn) => {
                    const on = selectedRouteId && btn.getAttribute('data-route-id') === selectedRouteId;
                    btn.classList.toggle('is-selected', !!on);
                    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
                });
                const allBtn = document.getElementById('legend-show-all');
                if (allBtn) {
                    allBtn.classList.toggle('is-selected', !filtered);
                    allBtn.setAttribute('aria-pressed', filtered ? 'false' : 'true');
                }
            }

            function fitNetworkView() {
                if (!map || !networkBounds) return;
                try { map.fitBounds(networkBounds, { padding: [36, 36], maxZoom: 12 }); } catch (_) {}
            }

            function setSelectedLine(routeId, opts) {
                const toggle = !!(opts && opts.toggle);
                const fit = !opts || opts.fit !== false;
                const wasFiltered = !!selectedRouteId;
                if (toggle && routeId && selectedRouteId === routeId) selectedRouteId = null;
                else selectedRouteId = routeId || null;

                drawnRoutes.forEach((r) => {
                    const show = !selectedRouteId || r.routeId === selectedRouteId;
                    [r._hitPolyline, r._polyline, r._hitSpurPolyline, r._spurPolyline].forEach((layer) => {
                        if (!layer) return;
                        if (show) {
                            if (!map.hasLayer(layer)) layer.addTo(map);
                        } else if (map.hasLayer(layer)) {
                            map.removeLayer(layer);
                        }
                    });
                });
                stationLayerItems.forEach((s) => {
                    const show = !selectedRouteId || (s.routes && s.routes.has(selectedRouteId));
                    [s.hit, s.marker].forEach((layer) => {
                        if (!layer) return;
                        if (show) {
                            if (!map.hasLayer(layer)) layer.addTo(map);
                        } else if (map.hasLayer(layer)) {
                            map.removeLayer(layer);
                        }
                    });
                });
                raiseStationMarkers();
                paintDisruptionOverlays(liveTrackBundle || emptyTracks, globalDisruptions);
                syncLineFilterChrome();
                syncTrackEditorChrome();
                if (!fit) return;
                if (selectedRouteId) {
                    const r = drawnRoutes.find((x) => x.routeId === selectedRouteId);
                    const fitBounds = L.latLngBounds([]);
                    let any = false;
                    [r?._polyline, r?._spurPolyline].forEach((layer) => {
                        if (!layer || !layer.getBounds) return;
                        try {
                            fitBounds.extend(layer.getBounds());
                            any = true;
                        } catch (_) {}
                    });
                    if (any) {
                        try { map.fitBounds(fitBounds, { padding: [48, 48], maxZoom: 13 }); } catch (_) {}
                    }
                } else if (wasFiltered) {
                    try { map.closePopup(); } catch (_) {}
                    fitNetworkView();
                }
            }

            function applySelectedLine(routeId) {
                userFilteredRail = true;
                if (trackEdit) {
                    if (routeId === trackEdit.routeId) return;
                    stopTrackEditor();
                }
                setSelectedLine(routeId, { toggle: true, fit: true });
            }

            function applyEmbedCorridorFocus(routeId) {
                const id = String(routeId || '').trim();
                if (id) setSelectedLine(id, { toggle: false, fit: true });
                else fitNetworkView();
            }

            // Map-tab embed follows the pinned corridor. Station SEO (?station=) must
            // isolate that stop instead — skip corridor fitBounds so the preview
            // does not open on the whole line. A route SEO link (?route=) and a
            // region map (?lines=all) are applied after the legend exists.
            if (isMapTabEmbed() && !stationFocusQuery.station && !routeFocusId && !showAllLines) {
                let pinned = '';
                try { pinned = localStorage.getItem('defaultRoute_' + currentRegion) || ''; } catch (_) {}
                applyEmbedCorridorFocus(pinned);
            }

            async function applyPublishedStationPins(index) {
                try {
                    const endpoint = typeof DYNAMIC_BASE_URL !== 'undefined' ? DYNAMIC_BASE_URL : 'https://metrorail-next-train-default-rtdb.firebaseio.com/';
                    const res = await fetch(`${endpoint}config/map_stations.json`);
                    if (!res.ok) return;
                    const data = await res.json();
                    if (!data || typeof data !== 'object') return;
                    const byNorm = {};
                    Object.keys(data).forEach((key) => {
                        const value = data[key];
                        const lat = Number(value && value.lat);
                        const lon = Number(value && value.lon);
                        if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
                        const raw = String((value && value.name) || key).replace(/ STATION/gi, '').trim().toUpperCase();
                        if (raw) byNorm[raw] = { lat, lon };
                    });
                    Object.keys(index).forEach((name) => {
                        const norm = String(name).replace(/ STATION/gi, '').trim().toUpperCase();
                        const hit = byNorm[norm];
                        if (!hit || !index[name]) return;
                        index[name].lat = hit.lat;
                        index[name].lon = hit.lon;
                    });
                } catch (_) {}
            }

            async function applyPublishedTrackForks() {
                try {
                    const endpoint = typeof DYNAMIC_BASE_URL !== 'undefined' ? DYNAMIC_BASE_URL : 'https://metrorail-next-train-default-rtdb.firebaseio.com/';
                    const res = await fetch(`${endpoint}config/track_forks.json`);
                    if (!res.ok) return;
                    const data = await res.json();
                    liveTrackForks = data && typeof data === 'object' ? data : {};
                } catch (_) {
                    liveTrackForks = {};
                }
            }
            await applyPublishedStationPins(globalStations);
            await applyPublishedTrackForks();
            if (liveTrackBundle) paintRouteLines(liveTrackBundle);

            // --- DRAW MARKERS (WITH NAKED HALO TOOLTIPS) ---
            Object.entries(globalStations).forEach(([name, data]) => {
                // Inactive / ghost stops keep coords for incident cuts, never a name label.
                if (isGhostStationName(name)) return;

                // Important = corridor terminals + designated transfer/relay hubs only
                // (multi-route intermediates like Mayfair stay small)
                const isHub = hubs.has(name);
                const isEnd = ends.has(name);
                const isMajor = isHub || isEnd;

                // GUARDIAN UX: Naked Halo Labeling
                const labelClass = isMajor 
                    ? 'font-bold text-[11px] text-gray-900 dark:text-white z-50 tooltip-dynamic tooltip-halo' 
                    : 'font-medium text-[9.5px] text-gray-700 dark:text-gray-300 tooltip-dynamic tooltip-halo minor-station-tooltip';

                const marker = L.circleMarker([data.lat, data.lon], {
                    radius: isMajor ? 5 : 2.5,
                    fillColor: "#ffffff",
                    color: isMajor ? "#1f2937" : "#3b82f6",
                    weight: isMajor ? 2 : 1,
                    opacity: 1,
                    fillOpacity: 1,
                    pane: 'nt-stations'
                }).addTo(map)
                  .bindPopup(
                      () => stationPopupHtml(data.origName, data.routes, drawnRoutes),
                      { maxWidth: 280, className: 'map-station-popup nt-map-popup' }
                  )
                  .bindTooltip(commuterMapStationName(data.origName), { 
                      permanent: true, 
                      direction: 'top',
                      offset: [0, -5],
                      className: labelClass
                  });
                const hit = L.circleMarker([data.lat, data.lon], {
                    radius: isMajor ? 14 : 12,
                    opacity: 0,
                    fillOpacity: 0,
                    pane: 'nt-stations',
                    interactive: true
                }).addTo(map);
                hit.on('click', () => marker.openPopup());
                marker._ntMajor = isMajor;
                stationLayerItems.push({ name, routes: data.routes, marker, hit, labelClass, isMajor });
            });
            // A station page can open a stop that has coordinates but no published times.
            // Those stops are kept off the live marker list, so the preview would otherwise
            // sit on an empty patch of map. A grey pin marks the stop without calling it active.
            (function placeFocusedInactiveStop() {
                const raw = stationFocusQuery.station || '';
                const latQ = stationFocusQuery.lat;
                const lonQ = stationFocusQuery.lon;
                if (!raw && (latQ == null || lonQ == null)) return;
                const normKey = (value) => String(value || '')
                    .replace(/ STATION$/i, '')
                    .replace(/[-_]+/g, ' ')
                    .replace(/\s+/g, ' ')
                    .trim()
                    .toUpperCase();
                const want = normKey(raw);
                const already = want && stationLayerItems.some((s) => normKey(s.name) === want);
                if (already) return;
                let lat = latQ;
                let lon = lonQ;
                if ((!Number.isFinite(lat) || !Number.isFinite(lon)) && want && STATION_COORDINATES[want]) {
                    lat = STATION_COORDINATES[want][0];
                    lon = STATION_COORDINATES[want][1];
                }
                if ((!Number.isFinite(lat) || !Number.isFinite(lon)) && want && geometryStations[want]) {
                    lat = geometryStations[want].lat;
                    lon = geometryStations[want].lon;
                }
                if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
                const labelClass = 'font-medium text-[9.5px] text-gray-700 dark:text-gray-300 tooltip-dynamic tooltip-halo minor-station-tooltip';
                const marker = L.circleMarker([lat, lon], {
                    radius: 6,
                    fillColor: '#9ca3af',
                    color: '#4b5563',
                    weight: 2,
                    opacity: 1,
                    fillOpacity: 1,
                    pane: 'nt-stations'
                }).addTo(map);
                marker._ntInactive = true;
                if (raw) {
                    marker.bindTooltip(commuterMapStationName(raw), {
                        permanent: true,
                        direction: 'top',
                        offset: [0, -5],
                        className: labelClass
                    });
                }
                stationLayerItems.push({
                    name: want || raw || 'STOP',
                    routes: new Set(),
                    marker,
                    labelClass,
                    isMajor: false
                });
            })();
            raiseStationMarkers();

            // SEO / deep-link: isolate the named stop at street-level zoom (pan to see the line).
            function focusStationFromQuery() {
                const raw = stationFocusQuery.station || '';
                const latQ = stationFocusQuery.lat;
                const lonQ = stationFocusQuery.lon;
                if (!raw && latQ == null && lonQ == null) return false;
                const normKey = (value) => String(value || '')
                    .replace(/ STATION$/i, '')
                    .replace(/[-_]+/g, ' ')
                    .replace(/\s+/g, ' ')
                    .trim()
                    .toUpperCase();
                const want = normKey(raw);
                let item = null;
                if (want) {
                    item = stationLayerItems.find((s) => normKey(s.name) === want)
                        || stationLayerItems.find((s) => {
                            const n = normKey(s.name);
                            return n === want || n.replace(/\s+/g, '') === want.replace(/\s+/g, '');
                        });
                }
                if (item?.marker && typeof item.marker.getLatLng === 'function') {
                    const ll = item.marker.getLatLng();
                    try { map.setView(ll, stationFocusZoom, { animate: false }); } catch (_) {}
                    try {
                        if (typeof item.marker.setRadius === 'function') item.marker.setRadius(7);
                        if (typeof item.marker.setStyle === 'function') {
                            if (item.marker._ntInactive) {
                                item.marker.setStyle({ color: '#4b5563', weight: 3, fillColor: '#9ca3af' });
                            } else {
                                item.marker.setStyle({ color: '#1d4ed8', weight: 3, fillColor: '#ffffff' });
                            }
                        }
                        item.marker.bringToFront?.();
                    } catch (_) {}
                    return true;
                }
                if (latQ != null && lonQ != null) {
                    try { map.setView([latQ, lonQ], stationFocusZoom, { animate: false }); } catch (_) {}
                    return true;
                }
                return false;
            }
            focusStationFromQuery();
            // Re-assert after layout — corridor paint / iframe size can nudge the view.
            if (stationFocusQuery.station || (stationFocusQuery.lat != null && stationFocusQuery.lon != null)) {
                requestAnimationFrame(() => {
                    focusStationFromQuery();
                    try { map.invalidateSize(false); } catch (_) {}
                    focusStationFromQuery();
                });
            }

            // --- BUILD DYNAMIC LEGEND ---
            const legendContent = document.getElementById('legend-content');
            if (legendContent) {
                legendContent.innerHTML = '';
                const allBtn = document.createElement('button');
                allBtn.type = 'button';
                allBtn.id = 'legend-show-all';
                allBtn.className = 'legend-item legend-item-all is-selected';
                allBtn.setAttribute('aria-pressed', 'true');
                allBtn.setAttribute('aria-label', 'Show all lines');
                allBtn.innerHTML = `<span class="color-dot" style="background:#94a3b8"></span><span class="text-gray-700 dark:text-gray-200">Show all lines</span>`;
                allBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    userFilteredRail = false;
                    setSelectedLine(null, { toggle: false, fit: true });
                });
                legendContent.appendChild(allBtn);
                drawnRoutes.forEach(item => {
                    let dotColor = item.color || '#94a3b8';
                    let isCritical = false;
                    let isWarning = false;

                    Object.values(globalDisruptions).flat().forEach(d => {
                        const mapDay = (typeof window !== 'undefined' && window.currentDayType) || 'weekday';
                        const mapTime = (typeof window !== 'undefined' && window.currentTime) || '';
                        if (typeof window.disruptionAppliesToDayAndTime === 'function'
                            && !window.disruptionAppliesToDayAndTime(d, mapDay, mapTime)) {
                            return;
                        }
                        if (d.tier === 'CRITICAL' && !(typeof window.disruptionShowsCancelledOnMap === 'function'
                            ? window.disruptionShowsCancelledOnMap(d)
                            : d.showCancelledOnMap === true)) {
                            return;
                        }
                        if (!d.stations || d.stations.length === 0) {
                            if (d.routeId === item.routeId) {
                                if (d.tier === 'CRITICAL') isCritical = true;
                                else if (d.tier === 'WARNING') isWarning = true;
                            }
                        } else if (d.stations.length >= 1) {
                            const normStations = d.stations.map(s => s.replace(/ STATION/gi, '').trim().toUpperCase());
                            const routeStationNames = item.validStops.map(s => s.name);
                            if (normStations.length >= 2) {
                                if (routeStationNames.includes(normStations[0]) && routeStationNames.includes(normStations[1])) {
                                    if (d.tier === 'CRITICAL') isCritical = true;
                                    else if (d.tier === 'WARNING') isWarning = true;
                                }
                            } else if (normStations.length === 1) {
                                if (routeStationNames.includes(normStations[0])) {
                                    if (d.tier === 'CRITICAL') isCritical = true;
                                    else if (d.tier === 'WARNING') isWarning = true;
                                }
                            }
                        }
                    });

                    if (!item.isActive) dotColor = '#94a3b8';
                    else if (isCritical) dotColor = '#ef4444';
                    else if (isWarning) dotColor = '#eab308';

                    const row = document.createElement('button');
                    row.type = 'button';
                    row.className = `legend-item ${!item.isActive ? 'opacity-80' : ''}`;
                    row.setAttribute('data-route-id', item.routeId);
                    row.setAttribute('aria-pressed', 'false');
                    row.setAttribute('aria-label', `Show ${item.name}`);
                    row.innerHTML = `
                            <span class="color-dot" style="background-color: ${dotColor}"></span>
                            <span class="text-gray-700 dark:text-gray-200 mr-2">${escapeMapHtml(item.name)}</span>
                    `;
                    row.addEventListener('click', (e) => {
                        e.stopPropagation();
                        applySelectedLine(item.routeId);
                    });
                    legendContent.appendChild(row);
                });
                if (readLegendOpenQuery()) {
                    const legendWrap = document.getElementById('legend-container');
                    const legendBtn = document.getElementById('legend-toggle-btn');
                    if (legendWrap) legendWrap.classList.add('is-open');
                    if (legendBtn) legendBtn.setAttribute('aria-expanded', 'true');
                }
            }

            if (showAllLines && !stationFocusQuery.station && !routeFocusId) {
                try { map.invalidateSize(false); } catch (_) {}
                fitNetworkView();
            }

            // Route SEO: open on that whole line. Show all lines still clears it.
            if (routeFocusId && !stationFocusQuery.station) {
                const focusRouteLine = () => {
                    if (!drawnRoutes.some((r) => r.routeId === routeFocusId)) return;
                    applyEmbedCorridorFocus(routeFocusId);
                };
                focusRouteLine();
                requestAnimationFrame(() => {
                    try { map.invalidateSize(false); } catch (_) {}
                    focusRouteLine();
                });
            } else if (listedLineIds.length && !stationFocusQuery.station) {
                const allow = new Set(listedLineIds);
                const focusListed = () => {
                    const fitBounds = L.latLngBounds([]);
                    let any = false;
                    drawnRoutes.forEach((r) => {
                        const show = allow.has(r.routeId);
                        [r._hitPolyline, r._polyline, r._hitSpurPolyline, r._spurPolyline].forEach((layer) => {
                            if (!layer) return;
                            if (show) {
                                if (!map.hasLayer(layer)) layer.addTo(map);
                                if (layer.getBounds && layer !== r._hitPolyline && layer !== r._hitSpurPolyline) {
                                    try { fitBounds.extend(layer.getBounds()); any = true; } catch (_) {}
                                }
                            } else if (map.hasLayer(layer)) {
                                map.removeLayer(layer);
                            }
                        });
                    });
                    stationLayerItems.forEach((s) => {
                        const show = s.routes && [...s.routes].some((id) => allow.has(id));
                        [s.hit, s.marker].forEach((layer) => {
                            if (!layer) return;
                            if (show) {
                                if (!map.hasLayer(layer)) layer.addTo(map);
                            } else if (map.hasLayer(layer)) {
                                map.removeLayer(layer);
                            }
                        });
                    });
                    raiseStationMarkers();
                    if (any) {
                        try { map.fitBounds(fitBounds, { padding: [48, 48], maxZoom: 13 }); } catch (_) {}
                    }
                };
                focusListed();
                requestAnimationFrame(() => {
                    try { map.invalidateSize(false); } catch (_) {}
                    focusListed();
                });
            }

            const trackEditLayer = L.layerGroup().addTo(map);
            const brushLayer = L.layerGroup().addTo(map);
            const vertexIcon = L.divIcon({ className: 'nt-track-vertex', iconSize: [16, 16], iconAnchor: [8, 8] });
            const vertexEndIcon = L.divIcon({ className: 'nt-track-vertex is-end', iconSize: [16, 16], iconAnchor: [8, 8] });
            const vertexDeleteIcon = L.divIcon({ className: 'nt-track-vertex', iconSize: [22, 22], iconAnchor: [11, 11] });
            const vertexDeleteEndIcon = L.divIcon({ className: 'nt-track-vertex is-end', iconSize: [22, 22], iconAnchor: [11, 11] });
            const vertexDeleteAnchorIcon = L.divIcon({ className: 'nt-track-vertex is-delete-anchor', iconSize: [22, 22], iconAnchor: [11, 11] });
            const TRACK_EDIT_HINTS = {
                move: 'Drag a dot along the rails. Zoom in for more dots.',
                add: 'Tap the line where the extra dot should go.',
                delete: 'Tap a dot to remove it. Delete stretch removes every dot between two taps.',
                brush: 'Drag the circle. Points inside are swept out to the rim. Pinch to resize.',
                stations: 'Drag a station pin. The rail line stays where it is.',
                fork: 'Tap Duff\'s Road split for the two lines. Or tap the junction, then the stations on each arm.'
            };
            const TRACK_EDIT_TOOLS = ['move', 'add', 'delete', 'brush', 'stations', 'fork'];
            let trackEditTool = 'move';
            let deleteStretch = false;
            let deleteAnchor = null;
            let brushCircle = null;
            let brushHandle = null;
            let brushRadiusM = 700;
            let brushDrag = null;
            let brushDragHeading = 0;
            let stationPinDragBound = false;

            function parseEditorStationNames(text) {
                return String(text || '')
                    .split(/[\n,]+/)
                    .map((s) => s.replace(/ STATION$/i, '').trim().toUpperCase())
                    .filter(Boolean);
            }

            function cloneLatLngs(coords) {
                return (coords || []).map((p) => [p[0], p[1]]);
            }

            function editorStopsFromNames(routeObj, names) {
                const pool = [...(routeObj.sheetStops || []), ...(routeObj.validStops || [])];
                const next = applyCanonicalStationOrder(routeObj.routeId, pool, routeObj.coords, names);
                return next.validStops && next.validStops.length > 1 ? next.validStops : routeObj.validStops;
            }

            function editorCoverStatus(coords, stops) {
                const along = stopsAlongPath(coords, stops);
                if (!along) return { ok: false, text: 'Need two stations and two points.' };
                const far = along.filter((p) => !(p.offM <= RAIL_BAKED_COVER_M));
                const orderOk = pathVisitsStopsInOrder(coords, stops);
                if (!far.length && orderOk) {
                    return { ok: true, text: 'Line reaches every station.' };
                }
                if (far.length) {
                    const p = far[0];
                    const km = p.offM >= 1000 ? `${(p.offM / 1000).toFixed(1)} km` : `${Math.round(p.offM)} m`;
                    return { ok: false, text: `${p.name} is ${km} off this line.` };
                }
                return { ok: false, text: 'Station order does not follow this line.' };
            }

            function vertexStride(zoom, n) {
                if (n <= 120) return 1;
                if (zoom >= 17) return 1;
                if (zoom >= 15) return Math.max(1, Math.ceil(n / 400));
                if (zoom >= 13) return Math.max(1, Math.ceil(n / 220));
                return Math.max(1, Math.ceil(n / 120));
            }

            function deleteHintText() {
                if (!deleteStretch) return TRACK_EDIT_HINTS.delete;
                if (deleteAnchor == null) return 'Tap the first dot of the stretch.';
                return 'Tap the last dot. Every dot between them is removed.';
            }

            function syncDeleteStretchChrome() {
                const btn = document.getElementById('nt-track-delete-stretch');
                if (btn) {
                    btn.classList.toggle('is-on', deleteStretch && trackEditTool === 'delete');
                    btn.setAttribute('aria-pressed', deleteStretch && trackEditTool === 'delete' ? 'true' : 'false');
                }
                const hint = document.getElementById('nt-track-editor-hint');
                if (hint && trackEditTool === 'delete') hint.textContent = deleteHintText();
            }

            function setDeleteStretch(on) {
                deleteStretch = !!on && trackEditTool === 'delete';
                deleteAnchor = null;
                syncDeleteStretchChrome();
                if (trackEdit) rebuildTrackVertices();
            }

            function setTrackEditTool(tool) {
                const prev = trackEditTool;
                trackEditTool = TRACK_EDIT_TOOLS.indexOf(tool) >= 0 ? tool : 'move';
                if (trackEditTool !== 'delete') {
                    deleteStretch = false;
                    deleteAnchor = null;
                }
                const html = document.documentElement;
                html.classList.toggle('nt-track-tool-add', trackEditTool === 'add');
                html.classList.toggle('nt-track-tool-delete', trackEditTool === 'delete');
                html.classList.toggle('nt-track-tool-brush', trackEditTool === 'brush');
                html.classList.toggle('nt-track-tool-stations', trackEditTool === 'stations');
                html.classList.toggle('nt-track-tool-fork', trackEditTool === 'fork');
                document.querySelectorAll('#nt-track-editor-tools [data-track-tool]').forEach((btn) => {
                    const on = btn.getAttribute('data-track-tool') === trackEditTool;
                    btn.classList.toggle('is-on', on);
                    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
                });
                const hint = document.getElementById('nt-track-editor-hint');
                if (hint) hint.textContent = trackEditTool === 'delete' ? deleteHintText() : (TRACK_EDIT_HINTS[trackEditTool] || TRACK_EDIT_HINTS.move);
                syncDeleteStretchChrome();
                syncBrush();
                if (trackEdit) rebuildTrackVertices();
                if (trackEditTool === 'fork' && prev !== 'fork' && trackEdit) hydrateForkTool();
            }

            function paintEditorVia() {
                const via = document.getElementById('nt-track-editor-via');
                if (!via || !trackEdit) return;
                via.textContent = (trackEdit.stops || []).map((s) => s.name).join(' · ');
            }

            function setStationsOpen(open) {
                const wrap = document.getElementById('nt-track-editor-stations-wrap');
                const btn = document.getElementById('nt-track-editor-stations-toggle');
                wrap?.classList.toggle('is-open', !!open);
                btn?.setAttribute('aria-expanded', open ? 'true' : 'false');
            }

            function syncTrackEditorChrome() {
                const html = document.documentElement;
                const can = mapOperatorAuthed && !isMapTabEmbed();
                const route = drawnRoutes.find((x) => x.routeId === selectedRouteId);
                const bakeId = route ? (route.bakeId || kznNorthBakeId(route.routeId)) : '';
                const baked = !!(route && bakeId && liveTrackBundle?.byId?.has(bakeId));
                const ready = can && !!route && baked;
                html.classList.toggle('nt-track-editor-ready', ready && !trackEdit);
                html.classList.toggle('nt-track-editing', !!trackEdit);
                const toggle = document.getElementById('nt-track-editor-toggle');
                if (toggle) {
                    if (can && route && !baked) toggle.title = 'This line has no baked gold track';
                    else toggle.title = 'Edit line';
                }
            }

            function paintEditorCover() {
                const el = document.getElementById('nt-track-editor-cover');
                if (!el || !trackEdit) return;
                const status = editorCoverStatus(trackEdit.coords, trackEdit.stops);
                el.textContent = status.text;
                el.classList.toggle('is-warn', !status.ok);
                el.classList.toggle('is-ok', status.ok);
                paintEditorVia();
            }

            function applyEditPreview(opts) {
                if (!trackEdit) return;
                const r = drawnRoutes.find((x) => x.routeId === trackEdit.routeId);
                if (!r) return;
                liveTrackBundle.byId.set(r.routeId, trackEdit.coords);
                if (!liveTrackBundle.stationOrderById) liveTrackBundle.stationOrderById = new Map();
                liveTrackBundle.stationOrderById.set(r.routeId, trackEdit.stops.map((s) => s.name));
                r.validStops = trackEdit.stops;
                r.coords = trackEdit.stops.map((s) => [s.lat, s.lon]);
                r.trackCoords = trackEdit.coords;
                if (r._polyline) r._polyline.setLatLngs(trackEdit.coords);
                if (r._hitPolyline) r._hitPolyline.setLatLngs(trackEdit.coords);
                if (r._hitPolyline) r._hitPolyline.setLatLngs(trackEdit.coords);
                if (!opts || opts.rebuild !== false) rebuildTrackVertices();
                paintEditorCover();
            }

            function rebuildTrackVertices() {
                trackEditLayer.clearLayers();
                if (!trackEdit || !trackEdit.coords) return;
                const coords = trackEdit.coords;
                const deleting = trackEditTool === 'delete';
                const stride = deleting ? 1 : vertexStride(map.getZoom(), coords.length);
                const canDrag = trackEditTool === 'move';
                for (let i = 0; i < coords.length; i++) {
                    const isEnd = i === 0 || i === coords.length - 1;
                    if (!isEnd && i % stride !== 0) continue;
                    const icon = deleting
                        ? (deleteAnchor === i ? vertexDeleteAnchorIcon : (isEnd ? vertexDeleteEndIcon : vertexDeleteIcon))
                        : (isEnd ? vertexEndIcon : vertexIcon);
                    const marker = L.marker(coords[i], {
                        icon,
                        draggable: canDrag,
                        pane: 'nt-track-edit',
                        keyboard: false
                    });
                    marker._ntVert = i;
                    marker.on('dragstart', () => {
                        snapshotTrackEdit();
                    });
                    marker.on('drag', (ev) => {
                        const ll = ev.latlng;
                        const idx = marker._ntVert;
                        if (!trackEdit || idx == null) return;
                        trackEdit.coords[idx] = [ll.lat, ll.lng];
                        const r = drawnRoutes.find((x) => x.routeId === trackEdit.routeId);
                        if (r?._polyline) r._polyline.setLatLngs(trackEdit.coords);
                        if (r?._hitPolyline) r._hitPolyline.setLatLngs(trackEdit.coords);
                    });
                    marker.on('dragend', () => {
                        applyEditPreview({ rebuild: false });
                    });
                    marker.on('click', (ev) => {
                        L.DomEvent.stop(ev);
                        if (trackEditTool !== 'delete') return;
                        if (!trackEdit || trackEdit.coords.length <= 2) return;
                        const idx = marker._ntVert;
                        if (deleteStretch) {
                            if (deleteAnchor == null) {
                                deleteAnchor = idx;
                                syncDeleteStretchChrome();
                                rebuildTrackVertices();
                                return;
                            }
                            if (idx === deleteAnchor) {
                                deleteAnchor = null;
                                syncDeleteStretchChrome();
                                rebuildTrackVertices();
                                return;
                            }
                            const from = Math.min(deleteAnchor, idx);
                            const to = Math.max(deleteAnchor, idx);
                            const removeCount = to - from + 1;
                            if (trackEdit.coords.length - removeCount < 2) {
                                const hint = document.getElementById('nt-track-editor-hint');
                                if (hint) hint.textContent = 'Leave at least two dots on the line.';
                                return;
                            }
                            snapshotTrackEdit();
                            trackEdit.coords.splice(from, removeCount);
                            deleteAnchor = null;
                            applyEditPreview();
                            syncDeleteStretchChrome();
                            return;
                        }
                        snapshotTrackEdit();
                        trackEdit.coords.splice(idx, 1);
                        applyEditPreview();
                    });
                    marker.addTo(trackEditLayer);
                }
            }

            function snapshotTrackEdit() {
                if (!trackEdit) return;
                trackEdit.undo.push({
                    coords: cloneLatLngs(trackEdit.coords),
                    names: trackEdit.stops.map((s) => s.name)
                });
                if (trackEdit.undo.length > 40) trackEdit.undo.shift();
            }

            function bindEditPolylineClicks() {
                const r = drawnRoutes.find((x) => x.routeId === trackEdit?.routeId);
                if (!r?._polyline) return;
                r._polyline.off('click', onEditLineClick);
                r._polyline.on('click', onEditLineClick);
                try { r._polyline.unbindPopup(); } catch (_) {}
            }

            function onEditLineClick(ev) {
                if (!trackEdit || trackEditTool !== 'add') return;
                L.DomEvent.stop(ev);
                const ll = ev.latlng;
                const coords = trackEdit.coords;
                let bestI = 0;
                let bestD = Infinity;
                for (let i = 0; i < coords.length - 1; i++) {
                    const d = pointToSegmentM(ll.lat, ll.lng, coords[i][0], coords[i][1], coords[i + 1][0], coords[i + 1][1]);
                    if (d < bestD) { bestD = d; bestI = i; }
                }
                snapshotTrackEdit();
                coords.splice(bestI + 1, 0, [ll.lat, ll.lng]);
                applyEditPreview();
            }

            function startTrackEditor() {
                if (isMapTabEmbed() || !mapOperatorAuthed) return;
                const r = drawnRoutes.find((x) => x.routeId === selectedRouteId);
                const bakeId = r ? (r.bakeId || kznNorthBakeId(r.routeId)) : '';
                if (!r || !bakeId || !liveTrackBundle?.byId?.has(bakeId)) return;
                const gold = cloneLatLngs((liveTrackBundle.goldById && liveTrackBundle.goldById.get(bakeId)) || liveTrackBundle.byId.get(bakeId));
                const coords = cloneLatLngs(r.trackCoords && r.trackCoords.length > 1 ? r.trackCoords : gold);
                if (coords.length < 2) return;
                const names = (r.validStops || []).map((s) => s.name);
                trackEdit = { routeId: r.routeId, coords, goldCoords: gold, stops: editorStopsFromNames(r, names), undo: [], fork: forkStateFromPublished(r.routeId) };
                const title = document.getElementById('nt-track-editor-title');
                if (title) title.textContent = r.name;
                const area = document.getElementById('nt-track-editor-stations');
                if (area) area.value = names.join('\n');
                setStationsOpen(false);
                setEditorCollapsed(false);
                setTrackEditTool('move');
                setSelectedLine(r.routeId, { toggle: false, fit: false });
                applyEditPreview();
                bindEditPolylineClicks();
                paintForkStatus();
                document.documentElement.classList.add('nt-track-editing');
                document.documentElement.classList.remove('nt-track-editor-ready');
                syncTrackEditorChrome();
            }

            function stopTrackEditor() {
                const id = trackEdit?.routeId;
                const r = drawnRoutes.find((x) => x.routeId === id);
                if (r?._polyline) r._polyline.off('click', onEditLineClick);
                trackEditLayer.clearLayers();
                clearBrush();
                trackEdit = null;
                trackEditTool = 'move';
                deleteStretch = false;
                deleteAnchor = null;
                document.documentElement.classList.remove(
                    'nt-track-editing',
                    'nt-track-tool-add',
                    'nt-track-tool-delete',
                    'nt-track-tool-brush',
                    'nt-track-tool-stations',
                    'nt-track-tool-fork'
                );
                setStationsOpen(false);
                paintRouteLines(liveTrackBundle);
                syncTrackEditorChrome();
            }

            function undoTrackEditor() {
                if (!trackEdit || !trackEdit.undo.length) return;
                deleteAnchor = null;
                const prev = trackEdit.undo.pop();
                trackEdit.coords = cloneLatLngs(prev.coords);
                const r = drawnRoutes.find((x) => x.routeId === trackEdit.routeId);
                trackEdit.stops = editorStopsFromNames(r || { routeId: trackEdit.routeId, validStops: trackEdit.stops }, prev.names);
                const area = document.getElementById('nt-track-editor-stations');
                if (area) area.value = prev.names.join('\n');
                applyEditPreview();
                syncDeleteStretchChrome();
            }

            function downloadTrackPatch() {
                if (!trackEdit) return;
                const r = drawnRoutes.find((x) => x.routeId === trackEdit.routeId);
                const names = trackEdit.stops.map((s) => s.name);
                const fileName = `track-patch-${currentRegion}-${trackEdit.routeId}.json`;
                const patch = {
                    kind: 'nexttrain-track-patch',
                    version: 1,
                    region: currentRegion,
                    routeId: trackEdit.routeId,
                    name: r ? r.name : trackEdit.routeId,
                    stationNames: names,
                    coordinateOrder: 'lon,lat',
                    coordinates: trackEdit.coords.map((p) => [p[1], p[0]])
                };
                const blob = new Blob([JSON.stringify(patch, null, 2)], { type: 'application/json' });
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = fileName;
                document.body.appendChild(a);
                a.click();
                a.remove();
                setTimeout(() => URL.revokeObjectURL(a.href), 2000);
                const el = document.getElementById('nt-track-editor-cover');
                if (el) {
                    el.textContent = `Saved ${fileName}. On the computer: npm run tracks:apply-patch`;
                    el.classList.remove('is-warn');
                    el.classList.add('is-ok');
                }
            }

            function stationOverrideKey(name) {
                return String(name || 'station').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 60) || 'station';
            }

            function setEditorStatus(text, ok) {
                const el = document.getElementById('nt-track-editor-cover');
                if (!el) return;
                el.textContent = text;
                el.classList.toggle('is-ok', !!ok);
                el.classList.toggle('is-warn', !ok);
            }

            function rememberStationMove(name, lat, lon) {
                if (!trackEdit) return;
                if (!trackEdit.stationMoves) trackEdit.stationMoves = {};
                const key = stationOverrideKey(name);
                trackEdit.stationMoves[key] = {
                    lat: Math.round(lat * 1e6) / 1e6,
                    lon: Math.round(lon * 1e6) / 1e6,
                    name
                };
                if (globalStations[name]) {
                    globalStations[name].lat = lat;
                    globalStations[name].lon = lon;
                }
            }

            function requestMapSave(node, body, routeId) {
                const id = String(Date.now());
                const parentWin = window.parent;
                if (!parentWin || parentWin === window) {
                    setEditorStatus('Open this map from the app while signed in to save.', false);
                    return;
                }
                window.__ntMapSaveWait = id;
                parentWin.postMessage({ type: 'nt-map-save', id, node, body, routeId: routeId || '' }, '*');
                setEditorStatus('Saving…', true);
                setTimeout(() => {
                    if (window.__ntMapSaveWait === id) {
                        setEditorStatus('Save did not reach the app. Sign in and try again.', false);
                    }
                }, 8000);
            }

            function forkStateFromPublished(routeId) {
                const raw = publishedForkForRoute(routeId);
                if (!raw || !raw.at) return { at: '', which: 0, branches: [[], []] };
                const branches = raw.branches && typeof raw.branches === 'object' ? raw.branches : {};
                const a = Array.isArray(branches.a?.stops) ? branches.a.stops.slice()
                    : Array.isArray(branches[0]?.stops) ? branches[0].stops.slice() : [];
                const b = Array.isArray(branches.b?.stops) ? branches.b.stops.slice()
                    : Array.isArray(branches[1]?.stops) ? branches[1].stops.slice() : [];
                return {
                    at: String(raw.at || '').toUpperCase().trim(),
                    which: 0,
                    branches: [a.map((s) => String(s).toUpperCase().trim()).filter(Boolean), b.map((s) => String(s).toUpperCase().trim()).filter(Boolean)]
                };
            }

            function forkBranchLabel(which) {
                if (trackEdit && trackEdit.routeId === 'kzn-bridgecity') {
                    return which === 1 ? 'Bridge City' : 'kwaMashu';
                }
                return which === 1 ? 'Branch B' : 'Branch A';
            }

            function paintForkBranchButtons() {
                const aBtn = document.getElementById('nt-track-fork-a');
                const bBtn = document.getElementById('nt-track-fork-b');
                const which = trackEdit && trackEdit.fork ? trackEdit.fork.which : 0;
                if (aBtn) {
                    aBtn.textContent = forkBranchLabel(0);
                    aBtn.classList.toggle('is-on', which !== 1);
                }
                if (bBtn) {
                    bBtn.textContent = forkBranchLabel(1);
                    bBtn.classList.toggle('is-on', which === 1);
                }
            }

            function paintForkStatus() {
                const el = document.getElementById('nt-track-editor-fork-status');
                const fork = trackEdit && trackEdit.fork;
                paintForkBranchButtons();
                if (!el) return;
                if (!fork || !fork.at) {
                    el.textContent = trackEdit && trackEdit.routeId === 'kzn-bridgecity'
                        ? 'Tap Duff\'s Road split to paint kwaMashu and Bridge City as two lines.'
                        : 'Tap the junction station, then the stations on this arm.';
                    return;
                }
                const aName = forkBranchLabel(0);
                const bName = forkBranchLabel(1);
                const which = forkBranchLabel(fork.which === 1 ? 1 : 0);
                const a = (fork.branches[0] || []).join(', ') || 'none yet';
                const b = (fork.branches[1] || []).join(', ') || 'none yet';
                el.textContent = `Two lines from ${fork.at}. Editing ${which}. ${aName}: ${a}. ${bName}: ${b}.`;
            }

            function applyForkLinePreview() {
                if (!trackEdit || !liveTrackBundle) return;
                const r = drawnRoutes.find((x) => x.routeId === trackEdit.routeId);
                const fork = trackEdit.fork;
                if (fork && fork.at && (fork.branches[0] || []).length && (fork.branches[1] || []).length) {
                    liveTrackForks[trackEdit.routeId] = {
                        routeId: trackEdit.routeId,
                        at: fork.at,
                        branches: {
                            a: { id: 'a', stops: (fork.branches[0] || []).slice() },
                            b: { id: 'b', stops: (fork.branches[1] || []).slice() }
                        }
                    };
                }
                if (r && r.routeId === KZN_MAP_KWAMASHU_ID) {
                    const baked = trackEdit.goldCoords || bakedLineFor(r.routeId, liveTrackBundle);
                    const mainStops = namedRouteStops(r, KZN_KWAMASHU_MAIN);
                    const stitched = baked && mainStops.length >= 2 ? stitchBakedStops(baked, mainStops) : null;
                    if (stitched && stitched.length > 1) trackEdit.coords = cloneLatLngs(stitched);
                } else if (r && r.routeId === 'kzn-bridgecity') {
                    const baked = trackEdit.goldCoords || bakedLineFor(r.routeId, liveTrackBundle);
                    const mainStops = kznBridgeCityMainStops(r);
                    const stitched = baked && mainStops.length >= 2 ? stitchBakedStops(baked, mainStops) : null;
                    if (stitched && stitched.length > 1) trackEdit.coords = cloneLatLngs(stitched);
                }
                paintRouteLines(liveTrackBundle);
                if (r?._polyline) bindEditPolylineClicks();
                rebuildTrackVertices();
                paintEditorCover();
            }

            function hydrateForkTool() {
                if (!trackEdit) return;
                const fork = trackEdit.fork;
                const empty = !fork || !fork.at || !(fork.branches[0] || []).length || !(fork.branches[1] || []).length;
                if (empty && trackEdit.routeId === 'kzn-bridgecity') {
                    applyDuffsRoadForkPreset();
                    return;
                }
                paintForkStatus();
                applyForkLinePreview();
            }

            function recordForkStation(name) {
                if (!trackEdit || trackEditTool !== 'fork') return;
                if (!trackEdit.fork) trackEdit.fork = { at: '', which: 0, branches: [[], []] };
                const fork = trackEdit.fork;
                const up = String(name || '').toUpperCase().trim();
                if (!up) return;
                if (!fork.at) fork.at = up;
                else if (up === fork.at) fork.at = up;
                else {
                    const list = fork.branches[fork.which] || (fork.branches[fork.which] = []);
                    const idx = list.indexOf(up);
                    if (idx >= 0) list.splice(idx, 1);
                    else list.push(up);
                }
                paintForkStatus();
                if (fork.at && (fork.branches[0] || []).length && (fork.branches[1] || []).length) {
                    applyForkLinePreview();
                }
            }

            function applyDuffsRoadForkPreset() {
                if (!trackEdit) return;
                trackEdit.fork = {
                    at: "DUFF'S ROAD",
                    which: 0,
                    branches: [['TEMBALIHLE', 'KWAMASHU'], ['BRIDGE CITY']]
                };
                if (trackEditTool !== 'fork') setTrackEditTool('fork');
                paintForkStatus();
                applyForkLinePreview();
                setEditorStatus("Two lines from Duff's Road: kwaMashu and Bridge City. Save fork to keep it.", true);
            }

            function setForkBranch(which) {
                if (!trackEdit) return;
                if (!trackEdit.fork) trackEdit.fork = { at: '', which: 0, branches: [[], []] };
                trackEdit.fork.which = which === 1 ? 1 : 0;
                paintForkStatus();
            }

            function beginStationDrag(item, ev) {
                if (trackEditTool !== 'stations' || !trackEdit) return;
                if (ev.originalEvent) L.DomEvent.stop(ev.originalEvent);
                try { item.marker.closePopup(); } catch (_) {}
                map.dragging.disable();
                const move = (e) => {
                    item.marker.setLatLng(map.mouseEventToLatLng(e));
                };
                const up = (e) => {
                    document.removeEventListener('pointermove', move);
                    document.removeEventListener('pointerup', up);
                    map.dragging.enable();
                    const ll = e && e.clientX != null ? map.mouseEventToLatLng(e) : item.marker.getLatLng();
                    item.marker.setLatLng(ll);
                    rememberStationMove(item.name, ll.lat, ll.lng);
                    setEditorStatus(`Moved ${item.name}. Save pins to keep it. The rail line stays put.`, true);
                };
                document.addEventListener('pointermove', move);
                document.addEventListener('pointerup', up);
            }

            function bindStationPinDrag() {
                if (stationPinDragBound) return;
                stationPinDragBound = true;
                stationLayerItems.forEach((item) => {
                    item.marker.on('mousedown', (ev) => beginStationDrag(item, ev));
                    item.marker.on('click', (ev) => {
                        if (trackEditTool !== 'stations' && trackEditTool !== 'fork') return;
                        L.DomEvent.stop(ev);
                        try { item.marker.closePopup(); } catch (_) {}
                        if (trackEditTool === 'fork') recordForkStation(item.name);
                    });
                });
            }

            function clearBrush() {
                brushLayer.clearLayers();
                brushCircle = null;
                brushHandle = null;
                brushDrag = null;
            }

            function brushBearing(a, b) {
                const lat1 = a.lat * Math.PI / 180;
                const lat2 = b.lat * Math.PI / 180;
                const dLon = (b.lng - a.lng) * Math.PI / 180;
                const y = Math.sin(dLon) * Math.cos(lat2);
                const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
                return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
            }

            function brushDestination(latlng, bearingDeg, metres) {
                const R = 6371000;
                const br = bearingDeg * Math.PI / 180;
                const lat1 = latlng.lat * Math.PI / 180;
                const lon1 = latlng.lng * Math.PI / 180;
                const ang = metres / R;
                const lat2 = Math.asin(Math.sin(lat1) * Math.cos(ang) + Math.cos(lat1) * Math.sin(ang) * Math.cos(br));
                const lon2 = lon1 + Math.atan2(
                    Math.sin(br) * Math.sin(ang) * Math.cos(lat1),
                    Math.cos(ang) - Math.sin(lat1) * Math.sin(lat2)
                );
                return [lat2 * 180 / Math.PI, ((lon2 * 180 / Math.PI + 540) % 360) - 180];
            }

            function bearingDelta(fromDeg, toDeg) {
                let d = (toDeg - fromDeg) % 360;
                if (d > 180) d -= 360;
                if (d < -180) d += 360;
                return d;
            }

            function sweepPointToRim(center, lat, lon, heading) {
                const ll = L.latLng(lat, lon);
                const dist = map.distance(center, ll);
                if (dist >= brushRadiusM) return null;
                const bearing = dist < 0.8 ? (heading || 0) : brushBearing(center, ll);
                return brushDestination(center, bearing, brushRadiusM + 0.6);
            }

            function arcSamples(center, fromLatLng, toLatLng, heading) {
                const a = brushBearing(center, fromLatLng);
                const b = brushBearing(center, toLatLng);
                const forward = bearingDelta(a, b);
                const back = bearingDelta(a, b - 360);
                let step = forward;
                if (Number.isFinite(heading)) {
                    const midForward = (a + forward / 2 + 360) % 360;
                    const midBack = (a + back / 2 + 360) % 360;
                    const score = (mid) => Math.abs(bearingDelta(mid, heading));
                    if (score(midBack) < score(midForward)) step = back;
                } else if (Math.abs(back) < Math.abs(forward)) {
                    step = back;
                }
                const span = Math.abs(step);
                if (span < 12) return [];
                const n = Math.min(16, Math.max(2, Math.round(span / 12)));
                const out = [];
                for (let k = 1; k < n; k++) {
                    out.push(brushDestination(center, a + step * (k / n), brushRadiusM + 0.6));
                }
                return out;
            }

            function sweepBrush(center, heading) {
                if (!trackEdit || !center) return;
                const coords = trackEdit.coords || [];
                if (coords.length < 2) return;
                const movedPins = document.getElementById('nt-track-editor-move-pins')?.checked;
                const next = [];
                coords.forEach((p) => {
                    const pushed = sweepPointToRim(center, p[0], p[1], heading);
                    next.push(pushed || p);
                });
                const out = [next[0]];
                for (let i = 1; i < next.length; i++) {
                    const prev = out[out.length - 1];
                    const cur = next[i];
                    const midLat = (prev[0] + cur[0]) / 2;
                    const midLon = (prev[1] + cur[1]) / 2;
                    if (map.distance(center, L.latLng(midLat, midLon)) < brushRadiusM * 0.98) {
                        arcSamples(center, L.latLng(prev[0], prev[1]), L.latLng(cur[0], cur[1]), heading)
                            .forEach((pt) => out.push(pt));
                    }
                    const last = out[out.length - 1];
                    if (last[0] !== cur[0] || last[1] !== cur[1]) out.push(cur);
                }
                trackEdit.coords = out;
                const line = drawnRoutes.find((x) => x.routeId === trackEdit.routeId);
                if (line?._polyline) line._polyline.setLatLngs(trackEdit.coords);
                if (line?._hitPolyline) line._hitPolyline.setLatLngs(trackEdit.coords);
                if (movedPins) {
                    stationLayerItems.forEach((item) => {
                        const ll = item.marker.getLatLng();
                        const pushed = sweepPointToRim(center, ll.lat, ll.lng, heading);
                        if (!pushed) return;
                        item.marker.setLatLng(pushed);
                        rememberStationMove(item.name, pushed[0], pushed[1]);
                    });
                }
            }

            function bindBrushPinch() {
                if (map._ntBrushPinch) return;
                map._ntBrushPinch = true;
                const pointers = new Map();
                let pinch = null;
                const el = map.getContainer();
                el.addEventListener('pointerdown', (ev) => {
                    if (trackEditTool !== 'brush' || !brushCircle) return;
                    pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
                    if (pointers.size === 2) {
                        const pts = [...pointers.values()];
                        pinch = {
                            dist: Math.max(8, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)),
                            radius: brushRadiusM,
                            snapped: false
                        };
                        map.dragging.disable();
                    }
                });
                el.addEventListener('pointermove', (ev) => {
                    if (!pointers.has(ev.pointerId)) return;
                    pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
                    if (!pinch || pointers.size < 2 || !brushCircle) return;
                    const pts = [...pointers.values()];
                    const dist = Math.max(8, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y));
                    if (!pinch.snapped) {
                        snapshotTrackEdit();
                        pinch.snapped = true;
                    }
                    brushRadiusM = Math.max(80, Math.min(4000, pinch.radius * (dist / pinch.dist)));
                    brushCircle.setRadius(brushRadiusM);
                    sweepBrush(brushCircle.getLatLng(), brushDragHeading);
                });
                const endPinch = (ev) => {
                    pointers.delete(ev.pointerId);
                    if (pointers.size < 2) {
                        if (pinch && pinch.snapped) applyEditPreview({ rebuild: true });
                        pinch = null;
                        if (trackEditTool === 'brush') map.dragging.enable();
                    }
                };
                el.addEventListener('pointerup', endPinch);
                el.addEventListener('pointercancel', endPinch);
            }

            function syncBrush() {
                if (trackEditTool !== 'brush' || !trackEdit) {
                    clearBrush();
                    return;
                }
                bindStationPinDrag();
                if (brushCircle) return;
                const center = map.getCenter();
                brushCircle = L.circle(center, {
                    radius: brushRadiusM,
                    color: '#2563eb',
                    weight: 2,
                    fillColor: '#2563eb',
                    fillOpacity: 0.12,
                    interactive: false
                }).addTo(brushLayer);
                brushHandle = L.marker(center, {
                    icon: vertexEndIcon,
                    draggable: true,
                    pane: 'nt-track-edit',
                    keyboard: false
                }).addTo(brushLayer);
                bindBrushPinch();
                brushHandle.on('dragstart', () => {
                    brushDrag = { start: brushHandle.getLatLng(), snapped: false };
                });
                brushHandle.on('drag', (ev) => {
                    if (!brushDrag || !trackEdit) return;
                    const ll = ev.latlng;
                    if (!brushDrag.snapped) {
                        snapshotTrackEdit();
                        brushDrag.snapped = true;
                    }
                    const moved = map.distance(brushDrag.start, ll);
                    if (moved > 0.4) brushDragHeading = brushBearing(brushDrag.start, ll);
                    brushDrag.start = ll;
                    if (brushCircle) brushCircle.setLatLng(ll);
                    sweepBrush(ll, brushDragHeading);
                });
                brushHandle.on('dragend', () => {
                    brushDrag = null;
                    applyEditPreview({ rebuild: true });
                    if (brushHandle && brushCircle) brushCircle.setLatLng(brushHandle.getLatLng());
                });
            }

            function resizeBrush(delta) {
                if (trackEdit && brushCircle) snapshotTrackEdit();
                brushRadiusM = Math.max(80, Math.min(4000, brushRadiusM + delta));
                if (brushCircle) {
                    brushCircle.setRadius(brushRadiusM);
                    sweepBrush(brushCircle.getLatLng(), brushDragHeading);
                    applyEditPreview({ rebuild: true });
                }
            }

            function setEditorCollapsed(collapsed) {
                const panel = document.getElementById('nt-track-editor');
                const btn = document.getElementById('nt-track-editor-collapse');
                if (!panel || !btn) return;
                panel.classList.toggle('is-min', !!collapsed);
                btn.textContent = collapsed ? 'Show' : 'Hide';
                btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
            }

            function saveStationPins() {
                const moves = trackEdit && trackEdit.stationMoves;
                if (!moves || !Object.keys(moves).length) {
                    setEditorStatus('Drag a pin first.', false);
                    return;
                }
                requestMapSave('config/map_stations', moves);
            }

            function saveTrackFork() {
                const fork = trackEdit && trackEdit.fork;
                if (!fork || !fork.at || !(fork.branches[0] || []).length || !(fork.branches[1] || []).length) {
                    setEditorStatus('Mark the split and both branches before saving.', false);
                    return;
                }
                requestMapSave('config/track_forks', {
                    routeId: trackEdit.routeId,
                    at: fork.at,
                    branches: {
                        a: { id: 'a', stops: fork.branches[0].slice() },
                        b: { id: 'b', stops: fork.branches[1].slice() }
                    }
                }, trackEdit.routeId);
            }

            function setMapOperatorAuthed(on) {
                mapOperatorAuthed = !!on;
                syncTrackEditorChrome();
            }

            document.getElementById('nt-track-editor-toggle')?.addEventListener('click', (e) => {
                e.stopPropagation();
                startTrackEditor();
            });
            document.getElementById('nt-track-editor-done')?.addEventListener('click', (e) => {
                e.stopPropagation();
                stopTrackEditor();
            });
            document.getElementById('nt-track-editor-collapse')?.addEventListener('click', (e) => {
                e.stopPropagation();
                const panel = document.getElementById('nt-track-editor');
                setEditorCollapsed(!panel?.classList.contains('is-min'));
            });
            document.getElementById('nt-track-editor-undo')?.addEventListener('click', (e) => {
                e.stopPropagation();
                undoTrackEditor();
            });
            document.getElementById('nt-track-editor-download')?.addEventListener('click', (e) => {
                e.stopPropagation();
                downloadTrackPatch();
            });
            document.getElementById('nt-track-editor-save-pins')?.addEventListener('click', (e) => {
                e.stopPropagation();
                saveStationPins();
            });
            document.getElementById('nt-track-fork-a')?.addEventListener('click', (e) => {
                e.stopPropagation();
                setForkBranch(0);
            });
            document.getElementById('nt-track-fork-b')?.addEventListener('click', (e) => {
                e.stopPropagation();
                setForkBranch(1);
            });
            document.getElementById('nt-track-fork-preset')?.addEventListener('click', (e) => {
                e.stopPropagation();
                applyDuffsRoadForkPreset();
            });
            document.getElementById('nt-track-fork-clear')?.addEventListener('click', (e) => {
                e.stopPropagation();
                if (!trackEdit) return;
                if (trackEdit.routeId === 'kzn-bridgecity') {
                    applyDuffsRoadForkPreset();
                    return;
                }
                trackEdit.fork = { at: '', which: 0, branches: [[], []] };
                if (liveTrackForks && trackEdit.routeId) delete liveTrackForks[trackEdit.routeId];
                paintForkStatus();
            });
            document.getElementById('nt-track-fork-save')?.addEventListener('click', (e) => {
                e.stopPropagation();
                saveTrackFork();
            });
            document.getElementById('nt-track-brush-smaller')?.addEventListener('click', (e) => {
                e.stopPropagation();
                resizeBrush(-150);
            });
            document.getElementById('nt-track-brush-larger')?.addEventListener('click', (e) => {
                e.stopPropagation();
                resizeBrush(150);
            });
            bindStationPinDrag();
            document.getElementById('nt-track-editor-stations-toggle')?.addEventListener('click', (e) => {
                e.stopPropagation();
                const wrap = document.getElementById('nt-track-editor-stations-wrap');
                setStationsOpen(!wrap?.classList.contains('is-open'));
            });
            document.querySelectorAll('#nt-track-editor-tools [data-track-tool]').forEach((btn) => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    setTrackEditTool(btn.getAttribute('data-track-tool'));
                });
            });
            document.getElementById('nt-track-delete-stretch')?.addEventListener('click', (e) => {
                e.stopPropagation();
                if (trackEditTool !== 'delete') setTrackEditTool('delete');
                setDeleteStretch(!deleteStretch);
            });
            document.getElementById('nt-track-editor-stations')?.addEventListener('change', () => {
                if (!trackEdit) return;
                const r = drawnRoutes.find((x) => x.routeId === trackEdit.routeId);
                if (!r) return;
                const names = parseEditorStationNames(document.getElementById('nt-track-editor-stations').value);
                if (names.length < 2) return;
                snapshotTrackEdit();
                trackEdit.stops = editorStopsFromNames(r, names);
                applyEditPreview();
            });
            map.on('zoomend', () => {
                if (trackEdit) rebuildTrackVertices();
            });
            setMapOperatorAuthed(isMapOperator());

            // --- 🛡️ GUARDIAN UX: MAP CONTROLS ---
            // Theme Toggle (compact chrome; zoom +/- removed — pinch / scroll zoom)
            const themeBtn = document.getElementById('custom-theme-btn');
            const themeSunSvg = '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>';
            const themeMoonSvg = '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"/></svg>';
            let isDarkNow = document.documentElement.classList.contains('dark');
            if (themeBtn) {
                themeBtn.innerHTML = isDarkNow ? themeMoonSvg : themeSunSvg;
                themeBtn.onclick = () => {
                    isDarkNow = !isDarkNow;
                    if (isDarkNow) {
                        document.documentElement.classList.add('dark');
                        try { localStorage.setItem('theme', 'dark'); } catch(e){}
                        if (typeof window.ntPersistTheme === 'function') window.ntPersistTheme('dark');
                        themeBtn.innerHTML = themeMoonSvg;
                    } else {
                        document.documentElement.classList.remove('dark');
                        try { localStorage.setItem('theme', 'light'); } catch(e){}
                        if (typeof window.ntPersistTheme === 'function') window.ntPersistTheme('light');
                        themeBtn.innerHTML = themeSunSvg;
                    }
                };
            }

            // 3. Auto-Locate Anti-Rubberband
            let lastKnownLatLng = null;
            let userMarker = null;
            let userRadius = null;
            let hideUserDotForShare = false;
            
            const pulsingIcon = L.divIcon({
                className: 'custom-div-icon',
                html: '<div class="gps-pulse"></div>',
                iconSize: [16, 16],
                iconAnchor: [8, 8]
            });

            const locateBtn = document.getElementById('custom-locate-btn');
            const locateIcon = locateBtn ? locateBtn.querySelector('svg') : null;

            function applyUserLocation(latlng, accuracy, fromParent) {
                lastKnownLatLng = latlng;
                const radius = (accuracy || 40) / 2;
                if (!userMarker) {
                    userMarker = L.marker(latlng, {icon: pulsingIcon}).addTo(map)
                        .bindPopup("<div class='text-xs font-bold text-center text-gray-900'>You are here<br><span class='text-[10px] text-gray-500 font-normal'>Within " + Math.round(radius) + " meters</span></div>");
                    userRadius = L.circle(latlng, radius, {
                        color: '#3b82f6', fillColor: '#3b82f6', fillOpacity: 0.15, weight: 1
                    }).addTo(map);
                } else {
                    userMarker.setLatLng(latlng);
                    userRadius.setLatLng(latlng);
                    userRadius.setRadius(radius);
                }
                applyShareHidesUserDot(hideUserDotForShare);
                if (locateIcon) {
                    locateIcon.classList.remove('animate-spin', 'text-gray-400');
                    locateIcon.classList.add('text-blue-600', 'dark:text-blue-400');
                }
                if (fromParent) return;
                try {
                    if (window.parent && window.parent !== window) {
                        window.parent.postMessage({
                            type: 'nt-map-location',
                            lat: latlng.lat,
                            lng: latlng.lng,
                            accuracy: accuracy || radius * 2
                        }, '*');
                    }
                } catch (_) {}
            }

            var geoWatchId = null;
            function stopBatterySafeWatch() {
                if (geoWatchId != null && navigator.geolocation) {
                    navigator.geolocation.clearWatch(geoWatchId);
                }
                geoWatchId = null;
            }
            function startBatterySafeWatch() {
                if (!navigator.geolocation || geoWatchId != null) return;
                geoWatchId = navigator.geolocation.watchPosition(
                    function (pos) {
                        applyUserLocation(
                            L.latLng(pos.coords.latitude, pos.coords.longitude),
                            pos.coords.accuracy
                        );
                    },
                    function (e) {
                        if (locateIcon) {
                            locateIcon.classList.remove('animate-spin', 'text-blue-600', 'dark:text-blue-400');
                            locateIcon.classList.add('text-gray-400');
                        }
                        if (e.code !== 1) console.warn("Location error:", e.message);
                    },
                    { enableHighAccuracy: false, maximumAge: 2500, timeout: 15000 }
                );
            }
            function syncStandaloneGeoWatch() {
                if (isMapTabEmbed()) return;
                if (document.hidden) stopBatterySafeWatch();
                else startBatterySafeWatch();
            }
            // Embed: parent map-tab.js owns the single watch. Standalone /map keeps one fused watch.
            if (!isMapTabEmbed()) {
                syncStandaloneGeoWatch();
                document.addEventListener('visibilitychange', syncStandaloneGeoWatch);
                window.addEventListener('pagehide', stopBatterySafeWatch);
                window.addEventListener('pageshow', syncStandaloneGeoWatch);
            }

            if (locateBtn) {
                locateBtn.onclick = (e) => {
                    e.stopPropagation();
                    if (lastKnownLatLng) {
                        map.flyTo(lastKnownLatLng, 15, { duration: 1.5 });
                    } else if (locateIcon) {
                        locateIcon.classList.add('animate-spin');
                    }
                    if (isMapTabEmbed()) {
                        try {
                            (window.parent || window).postMessage({ type: 'nt-map-request-locate' }, '*');
                        } catch (_) {}
                        return;
                    }
                    if (!navigator.geolocation) return;
                    navigator.geolocation.getCurrentPosition(
                        function (pos) {
                            applyUserLocation(
                                L.latLng(pos.coords.latitude, pos.coords.longitude),
                                pos.coords.accuracy
                            );
                            map.flyTo(lastKnownLatLng, 15, { duration: 1.2 });
                        },
                        function () {},
                        { enableHighAccuracy: true, maximumAge: 4000, timeout: 12000 }
                    );
                };
            }

            /** Rider markers from the parent Map tab (ride_pings with coarse GPS). */
            let ridePingLayer = null;
            let rideTrainMarkers = {};
            let rideLooseMarkers = [];
            let lastRidePings = [];
            var followTrainId = '';
            var pendingFocusTrainId = '';
            var followInteracting = false;
            var followUserHoldUntil = 0;
            var followUserPannedAway = false;
            var followPanAt = 0;

            function onFollowUserGrab() {
                followInteracting = true;
                followUserHoldUntil = Date.now() + 6000;
            }
            function onFollowUserRelease() {
                followInteracting = false;
                followUserHoldUntil = Date.now() + 2500;
                if (!followTrainId || !rideTrainMarkers[followTrainId]) return;
                var ll = rideTrainMarkers[followTrainId].getLatLng();
                if (ll && !map.getBounds().contains(ll)) followUserPannedAway = true;
            }
            map.on('dragstart', onFollowUserGrab);
            map.on('zoomstart', onFollowUserGrab);
            map.on('dragend', onFollowUserRelease);
            map.on('zoomend', onFollowUserRelease);

            function ensureSharedRailLine(routeId) {
                if (userFilteredRail) return;
                var rid = String(routeId || '');
                if (!rid) return;
                var found = null;
                for (var i = 0; i < drawnRoutes.length; i++) {
                    if (drawnRoutes[i].routeId === rid) { found = drawnRoutes[i]; break; }
                }
                if (!found) return;
                var latlngs = (found.trackCoords && found.trackCoords.length > 1) ? found.trackCoords : null;
                if ((!latlngs || latlngs.length < 2) && found.coords && found.coords.length > 1) latlngs = found.coords;
                if ((!latlngs || latlngs.length < 2) && found.validStops && found.validStops.length > 1) {
                    latlngs = found.validStops.map(function (s) {
                        return [s.lat, s.lon];
                    }).filter(function (p) {
                        return Number.isFinite(p[0]) && Number.isFinite(p[1]);
                    });
                }
                if (latlngs && latlngs.length > 1 && (!found.trackCoords || found.trackCoords.length < 2)) {
                    found.trackCoords = latlngs;
                }
                if ((!found._polyline) && latlngs && latlngs.length > 1) {
                    found._polyline = L.polyline(latlngs, {
                        color: found.color || '#16a34a',
                        weight: 5,
                        opacity: 0.95,
                        lineCap: 'round',
                        lineJoin: 'round'
                    });
                }
                [found._polyline, found._spurPolyline].forEach(function (layer) {
                    if (!layer) return;
                    if (!map.hasLayer(layer)) layer.addTo(map);
                    try {
                        layer.setStyle({ weight: 5, opacity: 0.95, dashArray: null });
                        layer.bringToFront();
                    } catch (_) {}
                });
            }
            function keepFollowedTrainInView(latlng) {
                if (!followTrainId || !latlng) return;
                if (followInteracting || Date.now() < followUserHoldUntil) return;
                var now = Date.now();
                if (now - followPanAt < 500) return;
                var bounds = map.getBounds();
                var inside = bounds.contains(latlng);
                if (followUserPannedAway) {
                    if (!inside) return;
                    followUserPannedAway = false;
                }
                if (!inside) {
                    followPanAt = now;
                    map.panTo(latlng, { animate: true, duration: 0.55 });
                    return;
                }
                if (!bounds.pad(-0.18).contains(latlng)) {
                    followPanAt = now;
                    map.panTo(latlng, { animate: true, duration: 0.4 });
                }
            }
            function focusRideTrainNow(trainId, routeId) {
                var id = String(trainId || '');
                if (!id) return;
                followTrainId = id;
                followUserPannedAway = false;
                followUserHoldUntil = Date.now() + 1200;
                userFilteredRail = false;
                if (routeId) ensureSharedRailLine(routeId);
                var marker = rideTrainMarkers[id];
                if (marker && marker._ntRailRouteId) ensureSharedRailLine(marker._ntRailRouteId);
                if (!marker) {
                    pendingFocusTrainId = id;
                    return;
                }
                pendingFocusTrainId = '';
                var z = map.getZoom();
                map.flyTo(marker.getLatLng(), z < 13 ? 14 : Math.min(z, 16), { duration: 0.8 });
            }
            function escapePing(s) {
                return String(s || '').replace(/[&<>"']/g, function (c) {
                    return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
                });
            }
            function isPingGpsStale(ping, now) {
                var at = Number(ping && (ping.fixAt || ping.acceptedAt || ping.lastPingAt || ping.at) || 0);
                return !at || ((now || Date.now()) - at) >= RIDE_GPS_STALE_MS;
            }
            function isPingCoastOver(ping, now) {
                var at = Number(ping && (ping.fixAt || ping.acceptedAt || ping.lastPingAt || ping.at) || 0);
                return !at || ((now || Date.now()) - at) >= RIDE_COAST_MAX_MS;
            }
            function applyShareHidesUserDot(hide) {
                hideUserDotForShare = !!hide;
                var el = userMarker && userMarker.getElement && userMarker.getElement();
                if (el) el.style.visibility = hide ? 'hidden' : '';
                if (userRadius) {
                    userRadius.setStyle({
                        opacity: hide ? 0 : 1,
                        fillOpacity: hide ? 0 : 0.15
                    });
                }
            }
            function railOvalYawDeg(bearing) {
                if (!Number.isFinite(bearing)) return 0;
                return bearing - 90;
            }
            function readableTrainLabelDeg(bearing) {
                var yaw = railOvalYawDeg(bearing);
                var readable = ((yaw % 360) + 360) % 360;
                if (readable > 180) readable -= 360;
                if (readable > 90) readable -= 180;
                if (readable < -90) readable += 180;
                return readable;
            }
            function liveTrainIconSpec(zoom, trainId, ping) {
                var z = typeof zoom === 'number' ? zoom : 12;
                var far = z < 11;
                var compact = z < 13;
                var paused = !!(ping && ping.trackingState === 'paused') || isPingCoastOver(ping);
                var stuck = !!(ping && ping.trainStatus === 'stuck');
                var box = far ? 36 : (compact ? 48 : 64);
                var bearing = ping && Number.isFinite(ping.bearing) ? ping.bearing : 0;
                return {
                    w: box,
                    h: box,
                    compact: compact,
                    far: far,
                    paused: paused,
                    stuck: stuck,
                    bearing: bearing
                };
            }
            function offsetLatLngByBearing(lat, lng, bearingDeg, metres) {
                var rad = ((Number(bearingDeg) + 90) * Math.PI) / 180;
                var mLat = metres / 111320;
                var mLng = metres / (111320 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
                return {
                    lat: lat + mLat * Math.cos(rad),
                    lng: lng + mLng * Math.sin(rad)
                };
            }
            function bearingsOppose(a, b) {
                if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
                var d = Math.abs(a - b) % 360;
                if (d > 180) d = 360 - d;
                return d >= 120;
            }
            function updateStationCallouts(trainPts) {
                if (!stationLayerItems.length) return;
                stationLayerItems.forEach(function (item) {
                    var marker = item.marker;
                    if (!marker || !marker.getLatLng) return;
                    var ll = marker.getLatLng();
                    var stPt = map.latLngToContainerPoint(ll);
                    var nearest = null;
                    (trainPts || []).forEach(function (t) {
                        if (!Number.isFinite(t.lat) || !Number.isFinite(t.lng)) return;
                        var pt = map.latLngToContainerPoint(L.latLng(t.lat, t.lng));
                        var d = stPt.distanceTo(pt);
                        if (!nearest || d < nearest.d) nearest = { d: d, dx: pt.x - stPt.x };
                    });
                    var close = !!(nearest && nearest.d < 42);
                    var dir = close ? (nearest.dx >= 0 ? 'left' : 'right') : 'top';
                    var tip = marker.getTooltip && marker.getTooltip();
                    if (!tip) return;
                    tip.options.direction = dir;
                    tip.options.offset = close
                        ? L.point(dir === 'right' ? 16 : -16, 0)
                        : L.point(0, -5);
                    var el = tip.getElement && tip.getElement();
                    if (el) {
                        var wasCallout = el.classList.contains('nt-station-callout');
                        if (wasCallout !== close) {
                            el.style.transition = 'none';
                            el.classList.toggle('nt-station-callout', close);
                            if (!close) {
                                var node = el;
                                requestAnimationFrame(function () {
                                    if (node && !node.classList.contains('nt-station-callout')) node.style.transition = '';
                                });
                            }
                        }
                    }
                    if (typeof tip._updatePosition === 'function') {
                        try { tip._updatePosition(); } catch (_) {}
                    }
                });
            }
            function liveTrainGlyphHtml(trainId, n, mine, spec) {
                var wrapCls = 'nt-live-train-wrap';
                var cls = 'nt-live-train-glyph';
                if (mine) {
                    cls += ' nt-live-train-glyph--mine';
                    wrapCls += ' nt-live-train-wrap--mine';
                }
                if (spec && spec.paused) {
                    cls += ' nt-live-train-glyph--paused';
                    wrapCls += ' nt-live-train-wrap--paused';
                }
                if (spec && spec.stuck && !(spec && spec.paused)) {
                    cls += ' nt-live-train-glyph--stuck';
                }
                if (spec && spec.far) {
                    wrapCls += ' nt-live-train-wrap--far';
                    cls += ' nt-live-train-glyph--far';
                } else if (spec && spec.compact) {
                    wrapCls += ' nt-live-train-wrap--compact';
                    cls += ' nt-live-train-glyph--compact';
                }
                var deg = spec && Number.isFinite(spec.bearing) ? spec.bearing : 0;
                var id = escapePing(String(trainId || ''));
                // Glyph is drawn east-west (long axis = CSS X). Geographic 0 is north.
                var yaw = railOvalYawDeg(deg);
                // The number is nested in the yawed glyph, so its child rotation must
                // produce the readable final angle rather than repeat the parent yaw.
                var labelCounterYaw = readableTrainLabelDeg(deg) - yaw;
                var numSize = id.length >= 6 ? '8px' : (id.length >= 5 ? '9px' : '10px');
                var numHtml = (spec && spec.far)
                    ? ''
                    : '<span class="nt-live-train-num" style="font-size:' + numSize + ';transform:rotate(' + labelCounterYaw + 'deg)">' + id + '</span>';
                return '<div class="' + wrapCls + '">'
                    + '<span class="nt-live-train-ring" aria-hidden="true"></span>'
                    + '<span class="nt-live-train-ring nt-live-train-ring--delay" aria-hidden="true"></span>'
                    + '<span class="' + cls + '" style="transform:rotate(' + yaw + 'deg)">'
                    + '<span class="nt-live-train-shell" aria-hidden="true"></span>'
                    + '<span class="nt-live-train-oval nt-live-train-oval--a" aria-hidden="true"></span>'
                    + '<span class="nt-live-train-oval nt-live-train-oval--b" aria-hidden="true"></span>'
                    + '<span class="nt-live-train-nose" aria-hidden="true"></span>'
                    + numHtml
                    + '</span></div>';
            }
            function sharingStatusCopy(count, mine) {
                var n = Math.max(0, Number(count) || 0);
                if (mine) {
                    var others = Math.max(0, n - 1);
                    if (others <= 0) return "You’re sharing";
                    if (others === 1) return "You and 1 other are sharing";
                    return "You and " + others + " others are sharing";
                }
                if (n <= 0) return "";
                if (n === 1) return "1 sharing";
                return n + " sharing";
            }
            function metricValue(value, fallback) {
                return value == null || value === '' ? (fallback || 'Unknown') : String(value);
            }
            function gpsPingSuccessAt(ping) {
                return Number(ping && (ping.fixAt || ping.acceptedAt || ping.lastPingAt || ping.at) || 0) || 0;
            }
            function formatGpsPingClock(at) {
                var ms = Number(at);
                if (!ms) return '';
                var d = new Date(ms);
                if (isNaN(d.getTime())) return '';
                var hh = String(d.getHours()).padStart(2, '0');
                var mm = String(d.getMinutes()).padStart(2, '0');
                var ss = String(d.getSeconds()).padStart(2, '0');
                return hh + ':' + mm + ':' + ss;
            }
            function ageMetric(at) {
                var sec = Math.max(0, Math.floor((Date.now() - Number(at || 0)) / 1000));
                if (!Number(at)) return 'Unknown';
                var m = Math.floor(sec / 60);
                var s = sec % 60;
                if (m <= 0) return s + ' sec';
                return m + 'm ' + s + ' sec';
            }
            function lastSeenMetric(place, at) {
                var station = String(place || 'on the route').trim() || 'on the route';
                var clock = formatGpsPingClock(at);
                return clock ? ('Last seen ' + station + ' - ' + clock) : ('Last seen ' + station);
            }
            function tickRidePopupFreshness() {
                document.querySelectorAll('[data-nt-gps-at]').forEach(function (el) {
                    var at = Number(el.getAttribute('data-nt-gps-at') || 0);
                    if (!at) return;
                    if (el.getAttribute('data-nt-gps-kind') === 'age') el.textContent = ageMetric(at);
                    if (el.getAttribute('data-nt-gps-kind') === 'last') {
                        el.textContent = lastSeenMetric(el.getAttribute('data-nt-last-seen') || 'on the route', at);
                    }
                });
            }
            if (!window.__ntRideFreshnessTick) {
                window.__ntRideFreshnessTick = true;
                setInterval(function () {
                    tickRidePopupFreshness();
                    applyRideTrainStalePause();
                }, 1000);
                setInterval(function () {
                    if (document.hidden) return;
                    var ids = Object.keys(rideTrainMarkers);
                    if (!ids.length) return;
                    var pts = [];
                    ids.forEach(function (id) {
                        var marker = rideTrainMarkers[id];
                        var ll = marker && marker.getLatLng && marker.getLatLng();
                        if (!ll) return;
                        pts.push({ lat: ll.lat, lng: ll.lng });
                    });
                    updateStationCallouts(pts);
                }, 200);
            }
            function coastRideMarker(marker, now) {
                var ping = marker && marker._ntRidePing;
                if (!ping || marker._ntRideFrame) return;
                if (ping.motionClass === 'still') return;
                var speed = Number(ping.speedMps);
                if (!Number.isFinite(speed) || speed < 1.5) return;
                var routeId = ping.routeId || marker._ntRailRouteId;
                var path = ridePathForRoute(routeId);
                if (!path || path.length < 2) return;
                var along = Number(marker._ntRailAlongM);
                if (!Number.isFinite(along)) return;
                var dest = Number(marker._ntCoastDestAlong);
                var bearing = Number.isFinite(Number(ping.bearing)) ? Number(ping.bearing) : marker._ntRailBearing;
                var dir = rideTravelDirAlongPath(path, along, dest, bearing);
                var prev = Number(marker._ntCoastAt) || (now - 1000);
                var dt = Math.min(1.2, Math.max(0, (now - prev) / 1000));
                marker._ntCoastAt = now;
                if (dt <= 0) return;
                var next = along + speed * dt * dir;
                if (Number.isFinite(dest)) {
                    if (dir > 0 && along <= dest && next > dest) next = dest;
                    if (dir < 0 && along >= dest && next < dest) next = dest;
                }
                var pos = pointAtRideAlongM(path, next);
                if (!pos) return;
                var facing = rideFacingAlongPath(path, next, dest, bearing);
                commitRailPose(marker, pos[0], pos[1], Number.isFinite(facing) ? facing : bearing, next, routeId);
            }
            function applyRideTrainStalePause() {
                var now = Date.now();
                Object.keys(rideTrainMarkers).forEach(function (trainId) {
                    var marker = rideTrainMarkers[trainId];
                    var ping = marker && marker._ntRidePing;
                    if (!marker || !ping) return;
                    var held = ping.trackingState === 'paused';
                    var coastOver = isPingCoastOver(ping, now);
                    if (!held && !coastOver) {
                        coastRideMarker(marker, now);
                        return;
                    }
                    if (marker._ntRideGrey) return;
                    marker._ntRideGrey = true;
                    ping.trackingState = 'paused';
                    ping.pauseReason = held ? (ping.pauseReason || 'user') : 'staleGps';
                    stopRideMarkerInterpolation(marker, marker._ntRideTarget);
                    paintLiveTrainIcon(marker, trainId, Number(marker._ntRideN) || 1, !!marker._ntRideMine, ping);
                });
            }
            function headingMetric(deg) {
                if (!Number.isFinite(deg)) return 'Unknown';
                var d = ((Math.round(deg) % 360) + 360) % 360;
                var cardinals = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
                return d + '° ' + cardinals[Math.round(d / 45) % 8];
            }
            function distanceMetric(metres) {
                if (!Number.isFinite(metres)) return 'Unknown';
                return metres < 1000 ? Math.round(metres) + ' m' : (metres / 1000).toFixed(1) + ' km';
            }
            function stopRideMarkerInterpolation(marker, target) {
                if (!marker) return;
                if (marker._ntRideFrame) {
                    cancelAnimationFrame(marker._ntRideFrame);
                    marker._ntRideFrame = 0;
                }
                if (target) {
                    var hold = L.latLng(target);
                    commitRailPose(marker, hold.lat, hold.lng, marker._ntRailBearing, marker._ntRailAlongM, marker._ntRailRouteId);
                }
            }
            // Keep in sync with src/lib/gps-freshness.js.
            // 18s is the sharer's own GPS-loss window. Receivers coast for a minute.
            var RIDE_GPS_STALE_MS = 18000;
            var RIDE_INTERPOLATION_MAX_MS = 18000;
            var RIDE_COAST_MAX_MS = 60000;
            var STATION_APPROACH_M = 160;
            var STATION_DWELL_SEC = 0.7;
            var STATION_CRAWL_SEC = 0.22;
            var RIDE_CRUISE_MPS = 12;
            // A train only travels one way. A new fix that lands this far or
            // less *behind* the glyph along the rail is GPS scatter: hold the
            // pose rather than slide the hull backwards and flip its nose.
            var RIDE_BACK_JITTER_M = 120;
            function flattenRidePath(coords) {
                if (!coords) return [];
                var out = [];
                function walk(item) {
                    if (!item) return;
                    if (Array.isArray(item) && item.length >= 2 && typeof item[0] === 'number' && typeof item[1] === 'number') {
                        out.push([item[0], item[1]]);
                        return;
                    }
                    if (item.lat != null && (item.lng != null || item.lon != null)) {
                        out.push([item.lat, item.lng != null ? item.lng : item.lon]);
                        return;
                    }
                    if (Array.isArray(item)) item.forEach(walk);
                }
                walk(coords);
                return out;
            }
            function ridePathForRoute(routeId) {
                var rid = String(routeId || '');
                var found = null;
                for (var i = 0; i < drawnRoutes.length; i++) {
                    if (rid && drawnRoutes[i].routeId === rid) { found = drawnRoutes[i]; break; }
                }
                if (!found && selectedRouteId) {
                    for (var j = 0; j < drawnRoutes.length; j++) {
                        if (drawnRoutes[j].routeId === selectedRouteId) { found = drawnRoutes[j]; break; }
                    }
                }
                if (!found) return [];
                // Same LineString as the green paint. Station-to-station `coords`
                // are straight chords, so the pill sits off the baked rail.
                var coords = (found.trackCoords && found.trackCoords.length > 1)
                    ? found.trackCoords
                    : null;
                if ((!coords || coords.length < 2) && found._polyline) {
                    try { coords = found._polyline.getLatLngs(); } catch (_) {}
                }
                if ((!coords || coords.length < 2) && found.coords && found.coords.length > 1) {
                    coords = found.coords;
                }
                return flattenRidePath(coords);
            }
            function rideSegmentFraction(pLat, pLon, aLat, aLon, bLat, bLon) {
                var lat0 = ((aLat + bLat) / 2) * Math.PI / 180;
                var toXY = function (lat, lon) {
                    return [
                        lon * Math.PI / 180 * 6371000 * Math.cos(lat0),
                        lat * Math.PI / 180 * 6371000
                    ];
                };
                var p = toXY(pLat, pLon);
                var a = toXY(aLat, aLon);
                var b = toXY(bLat, bLon);
                var abx = b[0] - a[0];
                var aby = b[1] - a[1];
                var len2 = abx * abx + aby * aby;
                if (len2 < 1) return 0;
                var t = ((p[0] - a[0]) * abx + (p[1] - a[1]) * aby) / len2;
                return Math.max(0, Math.min(1, t));
            }
            function projectOntoRidePath(path, lat, lng) {
                if (!path || path.length < 2) return null;
                var bestD = Infinity;
                var bestAlong = 0;
                var bestLat = path[0][0];
                var bestLng = path[0][1];
                var along = 0;
                for (var i = 1; i < path.length; i++) {
                    var a = path[i - 1];
                    var b = path[i];
                    var segM = railHaversineM(a[0], a[1], b[0], b[1]);
                    var t = segM > 0 ? rideSegmentFraction(lat, lng, a[0], a[1], b[0], b[1]) : 0;
                    var plat = a[0] + (b[0] - a[0]) * t;
                    var plng = a[1] + (b[1] - a[1]) * t;
                    var d = railHaversineM(lat, lng, plat, plng);
                    if (d < bestD) {
                        bestD = d;
                        bestAlong = along + segM * t;
                        bestLat = plat;
                        bestLng = plng;
                    }
                    along += segM;
                }
                return { alongM: bestAlong, lat: bestLat, lng: bestLng, lengthM: along, offM: bestD };
            }
            function pointAtRideAlongM(path, alongM) {
                if (!path || path.length < 2) return null;
                var remain = Math.max(0, alongM);
                for (var i = 1; i < path.length; i++) {
                    var a = path[i - 1];
                    var b = path[i];
                    var segM = railHaversineM(a[0], a[1], b[0], b[1]);
                    if (remain <= segM || i === path.length - 1) {
                        var t = segM > 0 ? Math.min(1, remain / segM) : 0;
                        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
                    }
                    remain -= segM;
                }
                var last = path[path.length - 1];
                return [last[0], last[1]];
            }
            function geoBearingDeg(aLat, aLng, bLat, bLng) {
                var lat1 = aLat * Math.PI / 180;
                var lat2 = bLat * Math.PI / 180;
                var dLon = (bLng - aLng) * Math.PI / 180;
                var y = Math.sin(dLon) * Math.cos(lat2);
                var x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
                var deg = Math.atan2(y, x) * 180 / Math.PI;
                return (deg + 360) % 360;
            }
            function rideTangentAlongPath(path, alongM) {
                if (!path || path.length < 2) return NaN;
                var remain = Math.max(0, alongM);
                var lastGood = NaN;
                for (var i = 1; i < path.length; i++) {
                    var a = path[i - 1];
                    var b = path[i];
                    var segM = railHaversineM(a[0], a[1], b[0], b[1]);
                    if (segM >= 2) lastGood = geoBearingDeg(a[0], a[1], b[0], b[1]);
                    if (remain <= segM || i === path.length - 1) {
                        if (segM >= 2) return geoBearingDeg(a[0], a[1], b[0], b[1]);
                        return lastGood;
                    }
                    remain -= segM;
                }
                return lastGood;
            }
            function bearingDiffDeg(a, b) {
                var d = Math.abs(a - b) % 360;
                return d > 180 ? 360 - d : d;
            }
            // Which way along the painted path this train travels: +1 with the
            // LineString, -1 against it. The sharer's timetable bearing (origin to
            // terminus heading at its progress) is authoritative; the terminus
            // position along the path is the fallback. Never derived from the
            // order two GPS fixes happened to arrive in.
            function rideTravelDirAlongPath(path, alongM, destAlongM, journeyBearing) {
                var tang = rideTangentAlongPath(path, alongM);
                if (Number.isFinite(journeyBearing) && Number.isFinite(tang)) {
                    return bearingDiffDeg(tang, journeyBearing) > 90 ? -1 : 1;
                }
                if (Number.isFinite(destAlongM) && Number.isFinite(alongM)) {
                    if (destAlongM + 12 < alongM) return -1;
                    if (destAlongM > alongM + 12) return 1;
                }
                return 1;
            }
            // Face the painted rail: long axis = local tangent, tip toward travel.
            function rideFacingAlongPath(path, alongM, destAlongM, journeyBearing) {
                var tang = rideTangentAlongPath(path, alongM);
                if (!Number.isFinite(tang)) return NaN;
                if (rideTravelDirAlongPath(path, alongM, destAlongM, journeyBearing) < 0) tang = (tang + 180) % 360;
                return tang;
            }
            function alongMForStationName(stations, name) {
                var key = String(name || '').replace(/\s+STATION$/i, '').trim().toUpperCase();
                if (!key) return NaN;
                for (var i = 0; i < (stations || []).length; i++) {
                    var n = String(stations[i].name || '').replace(/\s+STATION$/i, '').trim().toUpperCase();
                    if (n === key) return stations[i].alongM;
                }
                return NaN;
            }
            function applyTrainGlyphYaw(marker, bearingDeg) {
                if (!marker || !Number.isFinite(bearingDeg)) return;
                var root = marker.getElement && marker.getElement();
                if (!root) return;
                var glyph = root.querySelector('.nt-live-train-glyph');
                var num = root.querySelector('.nt-live-train-num');
                var yaw = railOvalYawDeg(bearingDeg);
                if (glyph) glyph.style.transform = 'rotate(' + yaw + 'deg)';
                if (num) num.style.transform = 'rotate(' + (readableTrainLabelDeg(bearingDeg) - yaw) + 'deg)';
                marker._ntRailBearing = bearingDeg;
            }
            function railBearingForMarker(marker, ping) {
                if (marker && Number.isFinite(marker._ntRailBearing)) return marker._ntRailBearing;
                if (ping && Number.isFinite(ping.bearing)) return ping.bearing;
                return 0;
            }
            function paintLiveTrainIcon(marker, trainId, n, mine, ping) {
                if (!marker) return;
                var bearing = railBearingForMarker(marker, ping);
                var spec = liveTrainIconSpec(map.getZoom(), trainId, Object.assign({}, ping || {}, { bearing: bearing }));
                marker.setIcon(L.divIcon({
                    className: 'nt-live-train',
                    html: liveTrainGlyphHtml(trainId, n, mine, spec),
                    iconSize: [spec.w, spec.h],
                    iconAnchor: [Math.round(spec.w / 2), Math.round(spec.h / 2)]
                }));
                if (Number.isFinite(bearing)) applyTrainGlyphYaw(marker, bearing);
            }
            // Outcome of a rail snap: the pill stays on the painted LineString.
            // Never fall back to raw GPS or a phone heading.
            function commitRailPose(marker, lat, lng, facing, alongM, routeId) {
                if (!marker || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
                marker.setLatLng([lat, lng]);
                marker._ntRailLatLng = { lat: lat, lng: lng };
                if (Number.isFinite(alongM)) marker._ntRailAlongM = alongM;
                if (routeId) marker._ntRailRouteId = String(routeId);
                if (Number.isFinite(facing)) applyTrainGlyphYaw(marker, facing);
                if (marker._ntTrainId && marker._ntTrainId === followTrainId) {
                    keepFollowedTrainInView(L.latLng(lat, lng));
                }
            }
            function rideAlongAtWarpedTime(samples, t01) {
                if (!samples) return NaN;
                var t = Math.max(0, Math.min(1, t01)) * samples.totalSec;
                var metres = samples.metres;
                var times = samples.times;
                if (t <= 0) return metres[0];
                for (var i = 1; i < times.length; i++) {
                    if (t <= times[i]) {
                        var span = times[i] - times[i - 1];
                        var u = span > 0 ? (t - times[i - 1]) / span : 1;
                        return metres[i - 1] + (metres[i] - metres[i - 1]) * u;
                    }
                }
                return metres[metres.length - 1];
            }
            function snapTrainToRail(lat, lng, opts) {
                var path = ridePathForRoute(opts && opts.routeId);
                if (path.length < 2) return null;
                var p = projectOntoRidePath(path, lat, lng);
                if (!p) return null;
                var stations = stationsAlongRidePath(path, opts && opts.routeId);
                var destAlong = Number(opts && opts.destAlong);
                if (!Number.isFinite(destAlong)) destAlong = alongMForStationName(stations, opts && opts.destination);
                var journeyBearing = Number(opts && opts.bearing);
                // Always sit on the painted corridor when one exists. A 250 m
                // cutoff left Pretoria GPS (yards / concourse) off the green
                // line with a raw heading instead of the rail tangent.
                return {
                    lat: p.lat,
                    lng: p.lng,
                    alongM: p.alongM,
                    offM: p.offM,
                    facing: rideFacingAlongPath(path, p.alongM, destAlong, journeyBearing),
                    travelDir: rideTravelDirAlongPath(path, p.alongM, destAlong, journeyBearing),
                    destAlong: destAlong,
                    journeyBearing: journeyBearing,
                    path: path
                };
            }
            function stationsAlongRidePath(path, routeId) {
                var rid = String(routeId || '');
                var stops = [];
                for (var i = 0; i < drawnRoutes.length; i++) {
                    if (drawnRoutes[i].routeId === rid && drawnRoutes[i].validStops) {
                        stops = drawnRoutes[i].validStops;
                        break;
                    }
                }
                if (!stops.length) {
                    stationLayerItems.forEach(function (item) {
                        if (!item || !item.marker) return;
                        if (rid && item.routes && item.routes.has && !item.routes.has(rid)) return;
                        var ll = item.marker.getLatLng();
                        stops.push({ lat: ll.lat, lon: ll.lng, name: item.name });
                    });
                }
                var out = [];
                stops.forEach(function (s) {
                    var lat = Number(s.lat);
                    var lon = Number(s.lon != null ? s.lon : s.lng);
                    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
                    var p = projectOntoRidePath(path, lat, lon);
                    if (!p || p.offM > 250) return;
                    out.push({ alongM: p.alongM, name: s.name || '' });
                });
                return out;
            }
            function buildStationAwareRideSamples(path, startAlong, endAlong, stations, opts) {
                var span = endAlong - startAlong;
                if (!Number.isFinite(span) || Math.abs(span) < 1) return null;
                var dir = span >= 0 ? 1 : -1;
                var lo = Math.min(startAlong, endAlong);
                var hi = Math.max(startAlong, endAlong);
                var cruise = Number(opts && opts.cruiseMps);
                if (!Number.isFinite(cruise) || cruise < 2) cruise = RIDE_CRUISE_MPS;
                cruise = Math.max(4, Math.min(25, cruise));
                var gpsAtStation = !!(opts && opts.atStation);
                var samples = [];
                var step = Math.max(8, Math.min(40, Math.abs(span) / 40));
                for (var m = lo; m <= hi; m += step) samples.push(m);
                if (samples[samples.length - 1] !== hi) samples.push(hi);
                (stations || []).forEach(function (st) {
                    if (st.alongM >= lo - 1 && st.alongM <= hi + 1) samples.push(st.alongM);
                });
                samples.sort(function (a, b) { return (a - b) * dir; });
                var uniq = [];
                samples.forEach(function (v) {
                    if (!uniq.length || Math.abs(uniq[uniq.length - 1] - v) > 0.5) uniq.push(v);
                });
                var times = [0];
                for (var i = 1; i < uniq.length; i++) {
                    var a = uniq[i - 1];
                    var b = uniq[i];
                    var ds = Math.abs(b - a);
                    var mid = (a + b) / 2;
                    var nearest = Infinity;
                    var atStation = false;
                    (stations || []).forEach(function (st) {
                        var d = Math.abs(st.alongM - mid);
                        if (d < nearest) nearest = d;
                        if (Math.abs(st.alongM - b) < 12) atStation = true;
                    });
                    var factor = nearest >= STATION_APPROACH_M ? 1 : Math.max(0.12, nearest / STATION_APPROACH_M);
                    var dt = ds / (cruise * factor);
                    if (atStation) {
                        var arriving = gpsAtStation && Math.abs(b - endAlong) < 25;
                        dt += arriving ? STATION_DWELL_SEC : STATION_CRAWL_SEC;
                    }
                    times.push(times[i - 1] + dt);
                }
                return { metres: uniq, times: times, totalSec: times[times.length - 1] || 0.4 };
            }
            function ridePosAtWarpedTime(path, samples, t01) {
                if (!samples) return null;
                var t = Math.max(0, Math.min(1, t01)) * samples.totalSec;
                var metres = samples.metres;
                var times = samples.times;
                if (t <= 0) return pointAtRideAlongM(path, metres[0]);
                for (var i = 1; i < times.length; i++) {
                    if (t <= times[i]) {
                        var span = times[i] - times[i - 1];
                        var u = span > 0 ? (t - times[i - 1]) / span : 1;
                        var along = metres[i - 1] + (metres[i] - metres[i - 1]) * u;
                        return pointAtRideAlongM(path, along);
                    }
                }
                return pointAtRideAlongM(path, metres[metres.length - 1]);
            }
            function interpolateAlongRidePath(marker, start, end, opts) {
                // Commuter phone GPS is the source of truth, but the hull never
                // leaves the painted rail. Project both ends onto the LineString.
                var routeId = opts && opts.routeId;
                var path = ridePathForRoute(routeId);
                if (path.length < 2) return null;
                var from = projectOntoRidePath(path, start.lat, start.lng);
                var to = projectOntoRidePath(path, end.lat, end.lng);
                if (!from || !to) return null;
                if (marker && Number.isFinite(marker._ntRailAlongM) && String(marker._ntRailRouteId || '') === String(routeId || '')) {
                    var locked = pointAtRideAlongM(path, marker._ntRailAlongM);
                    if (locked) {
                        from = {
                            alongM: marker._ntRailAlongM,
                            lat: locked[0],
                            lng: locked[1],
                            offM: 0,
                            lengthM: from.lengthM
                        };
                    }
                }
                if (Math.abs(to.alongM - from.alongM) < 2) return null;
                var stations = stationsAlongRidePath(path, routeId);
                var destAlong = Number(opts && opts.destAlong);
                if (!Number.isFinite(destAlong)) {
                    destAlong = alongMForStationName(stations, opts && opts.destination);
                }
                var speed = Number(opts && opts.speedMps);
                if (opts && opts.motionClass === 'still') return null;
                var label = String((opts && opts.lastSeenLabel) || '');
                var atStation = /^at\s/i.test(label) || (Number.isFinite(speed) && speed < 1.5 && (function () {
                    for (var i = 0; i < stations.length; i++) {
                        if (Math.abs(stations[i].alongM - to.alongM) < 40) return true;
                    }
                    return false;
                })());
                var samples = buildStationAwareRideSamples(path, from.alongM, to.alongM, stations, {
                    cruiseMps: Number.isFinite(speed) && speed >= 2 ? speed : RIDE_CRUISE_MPS,
                    atStation: atStation
                });
                if (!samples) return null;
                return {
                    path: path,
                    samples: samples,
                    endAlong: to.alongM,
                    destAlong: destAlong,
                    journeyBearing: Number(opts && opts.bearing)
                };
            }
            function interpolateRideMarkerLatLng(marker, target, immediate, opts) {
                if (!marker || !target) return;
                // A successful GPS ping always cancels the previous glide and retargets.
                stopRideMarkerInterpolation(marker);
                var rawEnd = L.latLng(target);
                var snap = snapTrainToRail(rawEnd.lat, rawEnd.lng, opts || {});
                if (!snap) {
                    // No painted path yet: keep the last on-rail pose. Never jump off the line.
                    if (marker._ntRailLatLng) {
                        applyTrainGlyphYaw(marker, marker._ntRailBearing);
                    }
                    return;
                }
                var end = L.latLng(snap.lat, snap.lng);
                marker._ntRideTarget = end;
                var endFacing = Number.isFinite(snap.facing) ? snap.facing : marker._ntRailBearing;
                var sameRoute = String(marker._ntRailRouteId || '') === String((opts && opts.routeId) || '');
                if (Number.isFinite(marker._ntRailAlongM) && sameRoute) {
                    var delta = snap.alongM - marker._ntRailAlongM;
                    var backwards = delta * (snap.travelDir || 1) < 0;
                    if (backwards && Math.abs(delta) <= RIDE_BACK_JITTER_M) {
                        // Scatter behind the hull: hold the rail pose, keep the nose forward.
                        applyTrainGlyphYaw(marker, endFacing);
                        return;
                    }
                    if (backwards) {
                        // A real move against the timetable direction (the sharer is
                        // being asked about it). Re-seat without a backwards glide.
                        commitRailPose(marker, end.lat, end.lng, endFacing, snap.alongM, opts && opts.routeId);
                        return;
                    }
                }
                var startSrc = marker._ntRailLatLng || marker.getLatLng();
                var start = L.latLng(startSrc.lat, startSrc.lng);
                var startSnap = projectOntoRidePath(snap.path, start.lat, start.lng);
                if (startSnap) start = L.latLng(startSnap.lat, startSnap.lng);
                var reduceMotion = false;
                try { reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) {}
                var along = (!immediate && !reduceMotion)
                    ? interpolateAlongRidePath(marker, start, end, opts || {})
                    : null;
                if (immediate || reduceMotion || !along || (start.lat === end.lat && start.lng === end.lng)) {
                    commitRailPose(marker, end.lat, end.lng, endFacing, snap.alongM, opts && opts.routeId);
                    return;
                }
                var duration = Math.max(450, Math.min(RIDE_INTERPOLATION_MAX_MS, along.samples.totalSec * 1000));
                var startedAt = performance.now();
                function frame(now) {
                    var t = Math.max(0, Math.min(1, (now - startedAt) / duration));
                    var alongNow = rideAlongAtWarpedTime(along.samples, t);
                    var pos = ridePosAtWarpedTime(along.path, along.samples, t)
                        || pointAtRideAlongM(along.path, alongNow);
                    // Nose follows the rail tangent, pointed by the timetable
                    // direction. The glide direction itself never flips the glyph.
                    var facing = rideFacingAlongPath(along.path, alongNow, along.destAlong, along.journeyBearing);
                    if (!Number.isFinite(facing)) facing = endFacing;
                    if (pos) {
                        commitRailPose(marker, pos[0], pos[1], facing, alongNow, opts && opts.routeId);
                    }
                    if (t < 1) {
                        marker._ntRideFrame = requestAnimationFrame(frame);
                    } else {
                        marker._ntRideFrame = 0;
                        var finishFacing = rideFacingAlongPath(along.path, along.endAlong, along.destAlong, along.journeyBearing);
                        commitRailPose(
                            marker,
                            end.lat,
                            end.lng,
                            Number.isFinite(finishFacing) ? finishFacing : endFacing,
                            along.endAlong,
                            opts && opts.routeId
                        );
                    }
                }
                marker._ntRideFrame = requestAnimationFrame(frame);
            }
            function bindRideTrainPopupActions(marker) {
                var ctx = marker && marker._ntRidePopupContext;
                if (!ctx) return;
                const resumeBtn = document.getElementById(ctx.resumeId);
                if (resumeBtn) {
                    resumeBtn.onclick = function () {
                        try {
                            (window.parent || window).postMessage({
                                type: 'nt-map-resume-share',
                                trainId: ctx.trainId,
                                routeId: ctx.routeId
                            }, '*');
                        } catch (_) {}
                        map.closePopup();
                    };
                }
                const btn = document.getElementById(ctx.joinId);
                if (btn) {
                    btn.onclick = function () {
                        try {
                            (window.parent || window).postMessage({
                                type: ctx.mine ? 'nt-map-stop-share' : 'nt-map-join-train',
                                trainId: ctx.trainId,
                                station: ctx.station,
                                routeId: ctx.routeId
                            }, '*');
                        } catch (_) {}
                        map.closePopup();
                    };
                }
                const detailsBtn = document.getElementById(ctx.detailsId);
                if (detailsBtn) {
                    detailsBtn.onclick = function () {
                        try {
                            (window.parent || window).postMessage({
                                type: 'nt-map-show-tracking-details',
                                trainId: ctx.trainId,
                                routeId: ctx.routeId,
                                mine: ctx.mine
                            }, '*');
                        } catch (_) {}
                        map.closePopup();
                    };
                }
                const sheetBtn = document.getElementById(ctx.sheetId);
                if (sheetBtn) {
                    sheetBtn.onclick = function () {
                        try {
                            (window.parent || window).postMessage({
                                type: 'nt-map-open-timetable',
                                trainId: ctx.trainId,
                                routeId: ctx.routeId
                            }, '*');
                        } catch (_) {}
                        map.closePopup();
                    };
                }
            }
            function renderRidePingMarkers(pings) {
                lastRidePings = Array.isArray(pings) ? pings : [];
                if (!ridePingLayer) ridePingLayer = L.layerGroup().addTo(map);
                rideLooseMarkers.forEach(function (marker) { ridePingLayer.removeLayer(marker); });
                rideLooseMarkers = [];
                if (!pings || !pings.length) {
                    Object.keys(rideTrainMarkers).forEach(function (trainId) {
                        stopRideMarkerInterpolation(rideTrainMarkers[trainId]);
                        ridePingLayer.removeLayer(rideTrainMarkers[trainId]);
                        delete rideTrainMarkers[trainId];
                    });
                    applyShareHidesUserDot(false);
                    updateStationCallouts([]);
                    return;
                }
                const trains = {};
                const loose = [];
                pings.forEach(function (p) {
                    if (typeof p.lat !== 'number' || typeof p.lng !== 'number') return;
                    if (p.trainId) {
                        const k = String(p.trainId);
                        (trains[k] = trains[k] || []).push(p);
                    } else loose.push(p);
                });
                var mineOnTrain = Object.keys(trains).some(function (id) {
                    return trains[id].some(function (p) { return !!p.mine; });
                });
                applyShareHidesUserDot(mineOnTrain);
                Object.keys(trains).forEach(function (id) {
                    var list = trains[id] || [];
                    ensureSharedRailLine((list[0] && list[0].routeId) || '');
                });

                const renderedTrainIds = {};
                const placedTrains = Object.keys(trains).map(function (trainId) {
                    const list = trains[trainId];
                    const consensus = list.reduce(function (a, b) {
                        return (Number(a.at) || 0) >= (Number(b.at) || 0) ? a : b;
                    }, list[0]);
                    const ids = {};
                    list.forEach(function (p) { ids[p.deviceId || (p.lat + ',' + p.lng)] = 1; });
                    const n = list.reduce(function (s, p) { return s + (Number(p.n) || 1); }, 0) || Object.keys(ids).length;
                    const mine = list.some(function (p) { return !!p.mine; });
                    const newest = consensus;
                    const destName = String(newest.destination || '').replace(/\s+STATION$/i, '').trim();
                    const prevMarker = rideTrainMarkers[trainId];
                    const prevLl = prevMarker && prevMarker._ntRailLatLng;
                    const prevBr = prevMarker && prevMarker._ntRailBearing;
                    const prevAlong = prevMarker && prevMarker._ntRailAlongM;
                    // newest.bearing is the sharer's timetable heading at its
                    // progress (origin to terminus), so the nose cannot swing
                    // round when GPS scatter arrives out of order.
                    const rail = snapTrainToRail(consensus.lat, consensus.lng, {
                        routeId: newest.routeId || list[0].routeId,
                        destination: destName,
                        bearing: Number.isFinite(Number(newest.bearing)) ? Number(newest.bearing) : NaN
                    });
                    if (!rail && !prevLl) return null;
                    const bearing = Number.isFinite(rail && rail.facing)
                        ? rail.facing
                        : (Number.isFinite(prevBr) ? prevBr : 0);
                    return {
                        trainId: trainId,
                        list: list,
                        newest: newest,
                        n: n,
                        mine: mine,
                        lat: rail ? rail.lat : prevLl.lat,
                        lng: rail ? rail.lng : prevLl.lng,
                        alongM: rail ? rail.alongM : (Number.isFinite(prevAlong) ? prevAlong : 0),
                        destAlong: rail ? rail.destAlong : NaN,
                        routeId: newest.routeId || list[0].routeId,
                        destination: destName,
                        bearing: bearing
                    };
                }).filter(Boolean);
                for (var pi = 0; pi < placedTrains.length; pi += 1) {
                    for (var pj = pi + 1; pj < placedTrains.length; pj += 1) {
                        var pa = placedTrains[pi];
                        var pb = placedTrains[pj];
                        var metres = map.distance(L.latLng(pa.lat, pa.lng), L.latLng(pb.lat, pb.lng));
                        if (metres > 90 || !bearingsOppose(pa.bearing, pb.bearing)) continue;
                        // Keep both hulls on the painted rail: separate along-track, never off to the side.
                        var pathA = ridePathForRoute(pa.routeId);
                        if (pathA.length >= 2) {
                            var aPos = pointAtRideAlongM(pathA, (pa.alongM || 0) - 10);
                            var bPos = pointAtRideAlongM(pathA, (pb.alongM || 0) + 10);
                            if (aPos) { pa.lat = aPos[0]; pa.lng = aPos[1]; }
                            if (bPos) { pb.lat = bPos[0]; pb.lng = bPos[1]; }
                        }
                    }
                }
                placedTrains.forEach(function (row) {
                    const trainId = row.trainId;
                    renderedTrainIds[trainId] = true;
                    const list = row.list;
                    const lat = row.lat;
                    const lng = row.lng;
                    const n = row.n;
                    const mine = row.mine;
                    const newest = row.newest;
                    function firstFinitePingField(key) {
                        for (var fi = 0; fi < list.length; fi++) {
                            var fv = list[fi] && list[fi][key];
                            if (typeof fv === 'number' && Number.isFinite(fv)) return fv;
                        }
                        return null;
                    }
                    const motionClass = (function () {
                        var raw = String(newest.motionClass || '').trim().toLowerCase();
                        return (raw === 'still' || raw === 'walk' || raw === 'ride') ? raw : '';
                    })();
                    const speedValue = (function () {
                        if (motionClass === 'still') return 0;
                        var s = firstFinitePingField('speedMps');
                        if (typeof s === 'number' && Number.isFinite(s)) return s;
                        if (motionClass === 'ride') return RIDE_CRUISE_MPS;
                        return s;
                    })();
                    const speed = typeof speedValue === 'number' ? speedValue : null;
                    const accuracyValue = firstFinitePingField('accuracy');
                    const railDistanceValue = firstFinitePingField('railDistanceM');
                    const pingAtValue = Number(newest.fixAt || newest.acceptedAt || newest.lastPingAt || newest.at || 0) || firstFinitePingField('fixAt') || firstFinitePingField('acceptedAt') || firstFinitePingField('at');
                    const paused = newest.trackingState === 'paused' || isPingCoastOver(newest);
                    const dest = String(newest.destination || '').replace(/\s+STATION$/i, '').trim();
                    const spec = liveTrainIconSpec(map.getZoom(), trainId, Object.assign({}, newest, { bearing: row.bearing }));
                    const icon = L.divIcon({
                        className: 'nt-live-train',
                        html: liveTrainGlyphHtml(trainId, n, mine, spec),
                        iconSize: [spec.w, spec.h],
                        iconAnchor: [Math.round(spec.w / 2), Math.round(spec.h / 2)]
                    });
                    let marker = rideTrainMarkers[trainId];
                    if (!marker) {
                        marker = L.marker([lat, lng], { icon: icon, zIndexOffset: 800, keyboard: true });
                        marker._ntRailLatLng = { lat: lat, lng: lng };
                        marker._ntRailAlongM = row.alongM;
                        marker._ntRailRouteId = String(row.routeId || '');
                        marker._ntRailBearing = row.bearing;
                        marker._ntTrainId = String(trainId);
                        marker.on('click', function (ev) {
                            L.DomEvent.stop(ev);
                            followTrainId = String(trainId);
                            followUserPannedAway = false;
                            userFilteredRail = false;
                            ensureSharedRailLine(row.routeId);
                            try {
                                (window.parent || window).postMessage({
                                    type: 'nt-map-show-tracking-details',
                                    trainId: trainId,
                                    routeId: newest.routeId || list[0].routeId || null,
                                    ping: Object.assign({}, newest, {
                                        bearing: row.bearing,
                                        lat: lat,
                                        lng: lng,
                                        speedMps: speed,
                                        motionClass: motionClass,
                                        accuracy: accuracyValue != null ? accuracyValue : newest.accuracy,
                                        railDistanceM: railDistanceValue != null ? railDistanceValue : newest.railDistanceM,
                                        onRails: true,
                                        fixAt: pingAtValue || newest.fixAt,
                                        acceptedAt: newest.acceptedAt || pingAtValue,
                                        at: newest.at || pingAtValue
                                    }),
                                    n: n,
                                    mine: mine
                                }, '*');
                            } catch (_) {}
                        });
                        marker.addTo(ridePingLayer);
                        rideTrainMarkers[trainId] = marker;
                    }
                    marker._ntRailBearing = row.bearing;
                    marker._ntTrainId = String(trainId);
                    paintLiveTrainIcon(marker, trainId, n, mine, Object.assign({}, newest, { bearing: row.bearing, trackingState: paused ? 'paused' : newest.trackingState }));
                    marker._ntRidePing = Object.assign({}, newest, {
                        bearing: row.bearing,
                        lat: lat,
                        lng: lng,
                        speedMps: speed,
                        motionClass: motionClass,
                        accuracy: accuracyValue != null ? accuracyValue : newest.accuracy,
                        railDistanceM: railDistanceValue != null ? railDistanceValue : newest.railDistanceM,
                        fixAt: pingAtValue || newest.fixAt,
                        acceptedAt: newest.acceptedAt || pingAtValue,
                        at: newest.at || pingAtValue
                    });
                    marker._ntRideN = n;
                    marker._ntRideMine = mine;
                    marker._ntRideGrey = paused;
                    marker._ntCoastDestAlong = row.destAlong;
                    marker._ntCoastAt = Date.now();
                    interpolateRideMarkerLatLng(marker, [lat, lng], paused || motionClass === 'still', {
                        routeId: newest.routeId || list[0].routeId,
                        speedMps: speed,
                        motionClass: motionClass,
                        lastSeenLabel: newest.lastSeenLabel || newest.station || '',
                        destination: dest,
                        destAlong: row.destAlong,
                        bearing: row.bearing
                    });
                });
                updateStationCallouts(placedTrains);
                if (pendingFocusTrainId && rideTrainMarkers[pendingFocusTrainId]) {
                    focusRideTrainNow(pendingFocusTrainId, rideTrainMarkers[pendingFocusTrainId]._ntRailRouteId);
                } else if (followTrainId && rideTrainMarkers[followTrainId]) {
                    keepFollowedTrainInView(rideTrainMarkers[followTrainId].getLatLng());
                }

                Object.keys(rideTrainMarkers).forEach(function (trainId) {
                    if (renderedTrainIds[trainId]) return;
                    stopRideMarkerInterpolation(rideTrainMarkers[trainId]);
                    ridePingLayer.removeLayer(rideTrainMarkers[trainId]);
                    delete rideTrainMarkers[trainId];
                });

                keepHubMarkerSize();
                loose.forEach(function (p) {
                    const mine = !!p.mine;
                    const marker = L.circleMarker([p.lat, p.lng], {
                        radius: mine ? 9 : 8,
                        color: mine ? '#1d4ed8' : '#d97706',
                        weight: 2,
                        fillColor: mine ? '#3b82f6' : '#fbbf24',
                        fillOpacity: 0.85
                    }).bindPopup(
                        "<div class='text-xs font-bold text-center text-gray-900'>"
                        + (mine ? 'You · ' : '') + (p.station || 'Person')
                        + "<br><span class='text-[10px] text-gray-500 font-normal'>visible until you stop</span></div>"
                    ).addTo(ridePingLayer);
                    rideLooseMarkers.push(marker);
                });
            }

            // Parent Map tab / external nudge (locate + trip contribute markers)
            window.addEventListener('message', function (ev) {
                const data = ev && ev.data;
                if (!data || typeof data !== 'object') return;
                if (data.type === 'nt-map-admin') {
                    setMapOperatorAuthed(!!data.authed);
                    return;
                }
                if (data.type === 'nt-map-save-result') {
                    if (window.__ntMapSaveWait && data.id && String(data.id) !== String(window.__ntMapSaveWait)) return;
                    window.__ntMapSaveWait = '';
                    setEditorStatus(data.ok ? 'Saved.' : 'Could not save. Sign in from the app and try again.', !!data.ok);
                    if (data.ok && trackEdit && trackEdit.fork && trackEdit.fork.at) {
                        applyForkLinePreview();
                    }
                    return;
                }
                if (data.type === 'nt-map-ride-pings') {
                    if (typeof data.followTrainId === 'string') {
                        if (data.followTrainId) {
                            if (data.followTrainId !== followTrainId) {
                                followTrainId = data.followTrainId;
                                followUserPannedAway = false;
                            }
                        } else if (!pendingFocusTrainId) {
                            followTrainId = '';
                        }
                    }
                    renderRidePingMarkers(data.pings || []);
                    return;
                }
                if (data.type === 'nt-map-focus-train' && data.trainId) {
                    focusRideTrainNow(data.trainId, data.routeId || '');
                    return;
                }
                if (data.type === 'nt-map-focus-route') {
                    if (followTrainId || pendingFocusTrainId) return;
                    if (isMapTabEmbed() && data.region) {
                        const next = String(data.region).toUpperCase();
                        if (VALID_MAP_REGIONS.includes(next) && next !== currentRegion) {
                            switchMapRegion(next);
                            return;
                        }
                    }
                    applyEmbedCorridorFocus(data.routeId);
                    return;
                }
                if (data.type === 'nt-map-contribute' && Number.isFinite(data.lat) && Number.isFinite(data.lng)) {
                    const ll = L.latLng(data.lat, data.lng);
                    applyUserLocation(ll, 40, true);
                    renderRidePingMarkers([{
                        lat: data.lat, lng: data.lng,
                        trainId: data.trainId, station: data.station
                    }]);
                    map.flyTo(ll, 14, { duration: 1.0 });
                    return;
                }
                if (data.type === 'nt-map-user-location' && Number.isFinite(data.lat) && Number.isFinite(data.lng)) {
                    applyUserLocation(L.latLng(data.lat, data.lng), data.accuracy, true);
                    return;
                }
                if (data.type !== 'nt-map-locate') return;
                if (Number.isFinite(data.lat) && Number.isFinite(data.lng)) {
                    const ll = L.latLng(data.lat, data.lng);
                    applyUserLocation(ll, data.accuracy, true);
                    map.flyTo(ll, 15, { duration: 1.2 });
                    return;
                }
                if (lastKnownLatLng) map.flyTo(lastKnownLatLng, 15, { duration: 1.2 });
                else if (locateIcon) locateIcon.classList.add('animate-spin');
            });


            // --- DYNAMIC TEXT RESIZING & PROGRESSIVE DISCLOSURE ---
            function keepHubMarkerSize() {
                const focusWant = String(stationFocusQuery.station || '')
                    .replace(/ STATION$/i, '')
                    .replace(/[-_]+/g, ' ')
                    .replace(/\s+/g, ' ')
                    .trim()
                    .toUpperCase();
                stationLayerItems.forEach((item) => {
                    if (!item.marker || typeof item.marker.setRadius !== 'function') return;
                    const nameKey = String(item.name || '')
                        .replace(/ STATION$/i, '')
                        .replace(/[-_]+/g, ' ')
                        .replace(/\s+/g, ' ')
                        .trim()
                        .toUpperCase();
                    const focused = !!(focusWant && nameKey === focusWant);
                    if (focused) {
                        item.marker.setRadius(7);
                        item.marker.setStyle({ color: '#1d4ed8', weight: 3, fillColor: '#ffffff' });
                        return;
                    }
                    const major = !!item.isMajor;
                    item.marker.setRadius(major ? 5 : 2.5);
                    item.marker.setStyle({
                        color: major ? '#1f2937' : '#3b82f6',
                        weight: major ? 2 : 1
                    });
                });
            }

            function updateTooltipSize() {
                const zoom = map.getZoom();
                const allTooltips = document.querySelectorAll('.tooltip-dynamic');
                const minorTooltips = document.querySelectorAll('.minor-station-tooltip');

                if (zoom < 11) {
                    allTooltips.forEach(t => t.style.opacity = '0');
                } else {
                    allTooltips.forEach(t => t.style.opacity = '1');
                    if (zoom < 13) {
                        minorTooltips.forEach(t => t.style.opacity = '0');
                    }
                }
            }

            var zoomGlyphTimer = 0;
            map.on('zoomend', function () {
                keepHubMarkerSize();
                updateTooltipSize();
                if (!lastRidePings.length) return;
                if (zoomGlyphTimer) clearTimeout(zoomGlyphTimer);
                zoomGlyphTimer = setTimeout(function () {
                    zoomGlyphTimer = 0;
                    renderRidePingMarkers(lastRidePings);
                }, 80);
            });
            setInterval(function () {
                if (document.hidden || !lastRidePings.length) return;
                renderRidePingMarkers(lastRidePings);
            }, 30000);
            updateTooltipSize(); 
        }

        // Network Lines starts closed on entry — open via the top-bar button.
    
