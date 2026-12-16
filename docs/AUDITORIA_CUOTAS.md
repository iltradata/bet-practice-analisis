# Auditoría de cuotas prematch — Más de 0,5 goles HT (2026-12-15)

Fuente: respuestas reales de API-Football (`/odds?fixture=`) ya guardadas en la caché local de la app (148 partidos del 15/12, consultados el día anterior, dentro de la ventana de 1–14 días). Catálogo verificado con una sola consulta a `/odds/bookmakers` y `/odds/bets` (2 solicitudes, vía `APIQuotaManager`, caché de 24 h).

> Decisión posterior (2026-12-15): Rushbet y BetPlay se retiraron de las casas autorizadas porque no existen en el catálogo de API-Football. Quedan Betano, 1xBet y Bet365. Las columnas se conservan abajo como registro de la auditoría.

## Identificadores verificados

| Casa | Id API-Football | En el catálogo del proveedor |
|---|---|---|
| Betano | 32 | Sí |
| 1xBet | 11 | Sí |
| Bet365 (B365) | 8 | Sí |
| Rushbet | — | **No** (el catálogo tiene 32 casas y ninguna es Rushbet) |
| BetPlay | — | **No** |

Mercado: id **6 · «Goals Over/Under First Half»**, selección **«Over 0.5»** (sin campo de hándicap aparte). No se usan «Goals Over/Under» (FT, id 5), ambos marcan ni 1X2.

## Resumen

| Indicador | Partidos |
|---|---|
| Auditados | 148 |
| Con cuotas prematch | 68 |
| Con mercado HT Over 0,5 (alguna casa) | 68 |
| Con al menos una de las cinco casas con precio | 68 |
| Sin cuota | 80 — todos «Sin cuotas prematch» (el proveedor no devolvió ninguna casa) |
| Errores internos de identificación (id ≠ nombre) | 0 |
| Cuota disponible descartada por el parser | 0 |

Cobertura por casa (precio HT Over 0,5 válido): 1xBet 68 · Betano 54 · Bet365 28 · Rushbet 0 · BetPlay 0.
Bet365 figura en 56 partidos pero solo publica el mercado HT en 28. Betano publica el mercado HT sin la línea Over 0,5 en 3 (Primavera 1 y Federation Cup de Bangladesh).
Mejor cuota: Betano 52 · 1xBet 14 · Bet365 2 (Weston-super-Mare – Billericay 1.33; Kruger United – Siwelele 1.57). En empate gana la primera en el orden Betano, Rushbet, BetPlay, 1xBet, Bet365.

Partidos sin cuotas: ligas menores y regionales (Israel Liga Alef, Saudi Division 2, Sudán, Mauritania, Túnez Ligue 2, Uganda, Congo), juveniles/reservas (Professional Development League, U21, Primavera, Reserve League), femeninas y copas menores (Thailand FA Cup, Northern Ireland League Cup, Coppa Titano).

## Detalle

| Partido | Competición | Cuotas prematch | Betano | Rushbet | BetPlay | 1xBet | Bet365 | Mercado HT | Resultado |
|---|---|---|---|---|---|---|---|---|---|
| Flamurtari – Besa Kavajë | Albania · 1st Division | No | — | — | — | — | — | No | Sin cuotas prematch |
| USM Alger – ASO Chlef | Algeria · Ligue 1 | No | — | — | — | — | — | No | Sin cuotas prematch |
| Bravos do Maquis FC – 1º de Agosto | Angola · Girabola | No | — | — | — | — | — | No | Sin cuotas prematch |
| Talleres Córdoba Res. – Racing Club Res. | Argentina · Reserve League | No | — | — | — | — | — | No | Sin cuotas prematch |
| Adelaide United – Brisbane Roar | Australia · A-League | Sí (9) | 1.30 | — | — | 1.21 | 1.25 | Sí | Mejor Betano 1.30 |
| Dhaka Wanderers – Bangladesh Police | Bangladesh · Federation Cup | Sí (4) | HT sin O0.5 | — | — | 1.15 | sin HT | Sí | Mejor 1xBet 1.15 |
| Mohammedan Dhaka – City Club | Bangladesh · Federation Cup | Sí (6) | HT sin O0.5 | — | — | 1.25 | sin HT | Sí | Mejor 1xBet 1.25 |
| PWD Sports Club – Arambagh | Bangladesh · Federation Cup | No | — | — | — | — | — | No | Sin cuotas prematch |
| Anderlecht W – Club Brugge W | Belgium · Super League Women | No | — | — | — | — | — | No | Sin cuotas prematch |
| Levski Sofia – Ludogorets | Bulgaria · Cup | Sí (7) | 1.53 | — | — | 1.48 | sin HT | Sí | Mejor Betano 1.53 |
| America de Cali – Once Caldas | Colombia · Copa Colombia | Sí (6) | 1.50 | — | — | 1.45 | 1.44 | Sí | Mejor Betano 1.50 |
| Simba – Blessing | Congo-DR · Ligue 1 | No | — | — | — | — | — | No | Sin cuotas prematch |
| Butras – AS New Soger | Congo-DR · Ligue 1 | No | — | — | — | — | — | No | Sin cuotas prematch |
| CS Manika – Lubumbashi Sport | Congo-DR · Ligue 1 | No | — | — | — | — | — | No | Sin cuotas prematch |
| Omonia Aradippou – Omonia Nicosia | Cyprus · 1. Division | Sí (7) | 1.34 | — | — | 1.26 | 1.30 | Sí | Mejor Betano 1.34 |
| El Gouna FC – Abu Qair Semad | Egypt · Premier League | Sí (7) | 1.60 | — | — | 1.52 | 1.53 | Sí | Mejor Betano 1.60 |
| Olympic El Qanah – Al Ittihad | Egypt · Premier League | Sí (8) | 1.65 | — | — | 1.54 | 1.57 | Sí | Mejor Betano 1.65 |
| Wadi Degla – Ceramica Cleopatra | Egypt · Premier League | Sí (8) | 1.50 | — | — | 1.41 | 1.44 | Sí | Mejor Betano 1.50 |
| Manchester City – Bradford | England · League Cup | Sí (9) | 1.16 | — | — | 1.12 | 1.14 | Sí | Mejor Betano 1.16 |
| Doncaster – Oxford United | England · League One | Sí (9) | 1.33 | — | — | 1.26 | 1.30 | Sí | Mejor Betano 1.33 |
| Barnsley – Milton Keynes Dons | England · League One | Sí (8) | 1.28 | — | — | 1.18 | 1.25 | Sí | Mejor Betano 1.28 |
| Peterborough – Notts County | England · League One | Sí (9) | 1.40 | — | — | 1.28 | 1.36 | Sí | Mejor Betano 1.40 |
| Colchester – Port Vale | England · League Two | Sí (8) | 1.47 | — | — | 1.36 | 1.40 | Sí | Mejor Betano 1.47 |
| Barrow – Forest Green | England · National League | No | — | — | — | — | — | No | Sin cuotas prematch |
| Weston-super-Mare – Billericay Town | England · National League - South | Sí (7) | 1.31 | — | — | 1.26 | 1.33 | Sí | Mejor Bet365 1.33 |
| Salisbury – Dorking Wanderers | England · National League - South | Sí (8) | 1.24 | — | — | 1.17 | 1.22 | Sí | Mejor Betano 1.24 |
| Torquay – Dover | England · National League - South | Sí (7) | 1.28 | — | — | 1.23 | 1.28 | Sí | Mejor Betano 1.28 |
| St Albans City – Brentwood Town | England · Non League Premier - Isthmian | Sí (5) | 1.28 | — | — | 1.25 | sin HT | Sí | Mejor Betano 1.28 |
| Cray Wanderers – Leatherhead | England · Non League Premier - Isthmian | Sí (5) | 1.28 | — | — | 1.23 | sin HT | Sí | Mejor Betano 1.28 |
| Ashton United – Bury | England · Non League Premier - Northern | Sí (5) | 1.24 | — | — | 1.22 | sin HT | Sí | Mejor Betano 1.24 |
| Guiseley AFC – Bamber Bridge | England · Non League Premier - Northern | Sí (5) | 1.21 | — | — | 1.17 | sin HT | Sí | Mejor Betano 1.21 |
| Gainsborough Trinity – Alfreton Town | England · Non League Premier - Northern | Sí (6) | 1.28 | — | — | 1.26 | sin HT | Sí | Mejor Betano 1.28 |
| Stourbridge – Anstey Nomads | England · Non League Premier - Southern Central | Sí (5) | 1.28 | — | — | 1.24 | sin HT | Sí | Mejor Betano 1.28 |
| Alvechurch – Leighton Town | England · Non League Premier - Southern Central | Sí (4) | 1.27 | — | — | 1.21 | sin HT | Sí | Mejor Betano 1.27 |
| Halesowen Town – Peterborough Sports | England · Non League Premier - Southern Central | Sí (4) | 1.24 | — | — | 1.19 | sin HT | Sí | Mejor Betano 1.24 |
| Real Bedford – Kettering Town | England · Non League Premier - Southern Central | Sí (4) | 1.24 | — | — | 1.17 | sin HT | Sí | Mejor Betano 1.24 |
| Hanwell Town – Uxbridge | England · Non League Premier - Southern South | Sí (5) | 1.30 | — | — | 1.24 | sin HT | Sí | Mejor Betano 1.30 |
| Chichester City – Gloucester City | England · Non League Premier - Southern South | Sí (5) | 1.28 | — | — | 1.21 | sin HT | Sí | Mejor Betano 1.28 |
| Exeter U21 – Bristol City U21 | England · Premier League Cup | No | — | — | — | — | — | No | Sin cuotas prematch |
| Fleetwood Town U21 – Sheffield United U21 | England · Professional Development League | No | — | — | — | — | — | No | Sin cuotas prematch |
| Huddersfield Town U21 – Bolton Wanderers Res. | England · Professional Development League | No | — | — | — | — | — | No | Sin cuotas prematch |
| Millwall U21 – Charlton Athletic U21 | England · Professional Development League | No | — | — | — | — | — | No | Sin cuotas prematch |
| Peterborough United U21 – Barnsley U21 | England · Professional Development League | No | — | — | — | — | — | No | Sin cuotas prematch |
| Wigan Athletic U21 – Sheffield Wednesday U21 | England · Professional Development League | No | — | — | — | — | — | No | Sin cuotas prematch |
| Colchester United U21 – Coventry City U21 | England · Professional Development League | No | — | — | — | — | — | No | Sin cuotas prematch |
| Queens Park Rangers U21 – Swansea City U21 | England · Professional Development League | No | — | — | — | — | — | No | Sin cuotas prematch |
| Fram Reykjavik – Fjolnir | Iceland · Reykjavik Cup | No | — | — | — | — | — | No | Sin cuotas prematch |
| Chanmari – Gokulam | India · I-League | No | — | — | — | — | — | No | Sin cuotas prematch |
| Nagaland United – Sreenidi Deccan | India · I-League | No | — | — | — | — | — | No | Sin cuotas prematch |
| Fard Alborz – Mes Soongoun | Iran · Azadegan League | Sí (1) | — | — | — | 1.46 | — | Sí | Mejor 1xBet 1.46 |
| Mes Rafsanjan – Saipa | Iran · Azadegan League | Sí (2) | — | — | — | 1.70 | — | Sí | Mejor 1xBet 1.70 |
| Novin Ahvaz – Mes Kerman | Iran · Azadegan League | Sí (1) | — | — | — | 1.51 | — | Sí | Mejor 1xBet 1.51 |
| Pars Jonoubi JAM – Niroye Zamini | Iran · Azadegan League | Sí (2) | — | — | — | 1.23 | — | Sí | Mejor 1xBet 1.23 |
| Hapoel Ironi Arraba – Tzeirey Tamra | Israel · Liga Alef | Sí (3) | — | — | — | 1.25 | — | Sí | Mejor 1xBet 1.25 |
| Hapoel Bnei Musmus – Hapoel Beit Shean | Israel · Liga Alef | Sí (3) | — | — | — | 1.28 | — | Sí | Mejor 1xBet 1.28 |
| Hapoel Migdal HaEmek – Beitar Nahariya | Israel · Liga Alef | Sí (2) | — | — | — | 1.24 | — | Sí | Mejor 1xBet 1.24 |
| Ironi Nesher – Hapoel Umm al-Fahm | Israel · Liga Alef | Sí (1) | — | — | — | 1.27 | — | Sí | Mejor 1xBet 1.27 |
| Maccabi Neve Sha'anan – Hapoel Tirat HaCarmel | Israel · Liga Alef | Sí (3) | — | — | — | 1.28 | — | Sí | Mejor 1xBet 1.28 |
| Maccabi Nujeidat Ahmed – Ironi Baka El Garbiya | Israel · Liga Alef | Sí (5) | — | — | — | 1.26 | — | Sí | Mejor 1xBet 1.26 |
| Tira – Hapoel Ironi Karmiel | Israel · Liga Alef | No | — | — | — | — | — | No | Sin cuotas prematch |
| Hapoel Hadera – FC Jerusalem | Israel · Liga Alef | No | — | — | — | — | — | No | Sin cuotas prematch |
| Hapoel Marmorek – Dimona | Israel · Liga Alef | No | — | — | — | — | — | No | Sin cuotas prematch |
| Holon Yermiyahu – Hapoel Herzliya | Israel · Liga Alef | No | — | — | — | — | — | No | Sin cuotas prematch |
| Kfar Saba 1928 – Hapoel Sderot | Israel · Liga Alef | No | — | — | — | — | — | No | Sin cuotas prematch |
| Maccabi Yavne – Tzeirey Tira | Israel · Liga Alef | No | — | — | — | — | — | No | Sin cuotas prematch |
| Maccabi Ashdod – Hapoel Mahane Yehuda | Israel · Liga Alef | No | — | — | — | — | — | No | Sin cuotas prematch |
| Nordia Jerusalem – Maccabi Kiryat Malachi | Israel · Liga Alef | No | — | — | — | — | — | No | Sin cuotas prematch |
| Shimshon Tel Aviv – Hapoel Azor | Israel · Liga Alef | No | — | — | — | — | — | No | Sin cuotas prematch |
| Hapoel Ihud Bnei Jatt – Hapoel Nazareth Illit | Israel · Liga Alef | No | — | — | — | — | — | No | Sin cuotas prematch |
| Hapoel Ramat HaSharon – Ironi Beit Shemesh | Israel · Liga Alef | No | — | — | — | — | — | No | Sin cuotas prematch |
| Genoa U20 – Cagliari U20 | Italy · Campionato Primavera - 1 | Sí (8) | HT sin O0.5 | — | — | 1.24 | sin HT | Sí | Mejor 1xBet 1.24 |
| Monza U20 – Empoli U20 | Italy · Campionato Primavera - 1 | No | — | — | — | — | — | No | Sin cuotas prematch |
| Bologna – Palermo | Italy · Coppa Italia | Sí (9) | 1.37 | — | — | 1.32 | 1.33 | Sí | Mejor Betano 1.37 |
| KCB – Kenya Police | Kenya · FKF Premier League | No | — | — | — | — | — | No | Sin cuotas prematch |
| Reyady Abaseya – Tadamon Sour | Lebanon · Premier League | No | — | — | — | — | — | No | Sin cuotas prematch |
| Shabab Al Sahel – Al Akhaa Al Ahli | Lebanon · Premier League | No | — | — | — | — | — | No | Sin cuotas prematch |
| AS Kayes – CS Bamako | Mali · Première Division | No | — | — | — | — | — | No | Sin cuotas prematch |
| Nouadhibou – N'Zidane | Mauritania · Premier League | No | — | — | — | — | — | No | Sin cuotas prematch |
| SNIM – Armée | Mauritania · Premier League | No | — | — | — | — | — | No | Sin cuotas prematch |
| Kaédi – Kédia | Mauritania · Premier League | No | — | — | — | — | — | No | Sin cuotas prematch |
| Staphorst – VV Scherpenzeel | Netherlands · Derde Divisie | Sí (2) | — | — | — | 1.15 | — | Sí | Mejor 1xBet 1.15 |
| Cambuur U21 – Feyenoord U21 | Netherlands · U21 Divisie 1 | No | — | — | — | — | — | No | Sin cuotas prematch |
| Ballymena United – Linfield | Northern-Ireland · League Cup | No | — | — | — | — | — | No | Sin cuotas prematch |
| Queen's University – Cliftonville FC | Northern-Ireland · League Cup | No | — | — | — | — | — | No | Sin cuotas prematch |
| Academico Viseu U23 – Rio Ave U23 | Portugal · Liga Revelação U23 | Sí (7) | 1.31 | — | — | 1.26 | sin HT | Sí | Mejor Betano 1.31 |
| Benfica U23 – Portimonense U23 | Portugal · Liga Revelação U23 | Sí (7) | 1.24 | — | — | 1.17 | sin HT | Sí | Mejor Betano 1.24 |
| Estrela U23 – Gil Vicente U23 | Portugal · Liga Revelação U23 | Sí (7) | 1.26 | — | — | 1.19 | sin HT | Sí | Mejor Betano 1.26 |
| Leixões U23 – Santa Clara U23 | Portugal · Liga Revelação U23 | Sí (7) | 1.23 | — | — | 1.16 | sin HT | Sí | Mejor Betano 1.23 |
| Marítimo U23 – Estoril U23 | Portugal · Liga Revelação U23 | Sí (7) | 1.28 | — | — | 1.22 | sin HT | Sí | Mejor Betano 1.28 |
| Penafiel U23 – Torreense U23 | Portugal · Liga Revelação U23 | Sí (7) | 1.27 | — | — | 1.19 | sin HT | Sí | Mejor Betano 1.27 |
| Farense U23 – Felgueiras U23 | Portugal · Liga Revelação U23 | Sí (9) | 1.28 | — | — | 1.21 | sin HT | Sí | Mejor Betano 1.28 |
| Sporting CP U23 – Famalicão U23 | Portugal · Liga Revelação U23 | Sí (6) | 1.29 | — | — | 1.24 | sin HT | Sí | Mejor Betano 1.29 |
| Vizela U23 – Moreirense U23 | Portugal · Liga Revelação U23 | Sí (7) | 1.35 | — | — | 1.28 | sin HT | Sí | Mejor Betano 1.35 |
| Concordia – CSA Steaua Bucureşti | Romania · Liga II | Sí (4) | 1.32 | — | — | 1.26 | — | Sí | Mejor Betano 1.32 |
| Rayon Sports – Al Merreikh | Rwanda · National Soccer League | No | — | — | — | — | — | No | Sin cuotas prematch |
| Tre Fiori – Domagnano | San-Marino · Coppa Titano | No | — | — | — | — | — | No | Sin cuotas prematch |
| Al Bukayriyah – Jeddah Club | Saudi-Arabia · Division 1 | No | — | — | — | — | — | No | Sin cuotas prematch |
| Damac – Al-Raed | Saudi-Arabia · Division 1 | Sí (5) | 1.39 | — | — | 1.38 | sin HT | Sí | Mejor Betano 1.39 |
| Al Hada – Jerash | Saudi-Arabia · Division 2 | No | — | — | — | — | — | No | Sin cuotas prematch |
| Al Jubail – Al-Washm | Saudi-Arabia · Division 2 | No | — | — | — | — | — | No | Sin cuotas prematch |
| Al Najoom – Al Sharq | Saudi-Arabia · Division 2 | No | — | — | — | — | — | No | Sin cuotas prematch |
| Al-Kawkab – Al Shoalah | Saudi-Arabia · Division 2 | No | — | — | — | — | — | No | Sin cuotas prematch |
| Al Arabi SC – Al Loa | Saudi-Arabia · Division 2 | No | — | — | — | — | — | No | Sin cuotas prematch |
| Jubbah – Al Rawdhah | Saudi-Arabia · Division 2 | No | — | — | — | — | — | No | Sin cuotas prematch |
| Najran – Qilwah | Saudi-Arabia · Division 2 | No | — | — | — | — | — | No | Sin cuotas prematch |
| Al Qous – Al Entesar | Saudi-Arabia · Division 2 | No | — | — | — | — | — | No | Sin cuotas prematch |
| Al-Ahli Jeddah – Al-Ettifaq | Saudi-Arabia · Pro League | Sí (8) | 1.26 | — | — | 1.14 | 1.22 | Sí | Mejor Betano 1.26 |
| Al-Hazm – Al-Qadisiyah FC | Saudi-Arabia · Pro League | Sí (8) | 1.26 | — | — | 1.13 | 1.22 | Sí | Mejor Betano 1.26 |
| Dunfermline – Morton | Scotland · Championship | Sí (7) | 1.34 | — | — | 1.25 | sin HT | Sí | Mejor Betano 1.34 |
| Cove Rangers – East Kilbride | Scotland · League One | Sí (7) | 1.34 | — | — | 1.26 | 1.30 | Sí | Mejor Betano 1.34 |
| Spartans – Dumbarton | Scotland · League Two | Sí (7) | 1.27 | — | — | 1.23 | 1.25 | Sí | Mejor Betano 1.27 |
| Gomora United FC – NWU FC | South-Africa · 1st Division | No | — | — | — | — | — | No | Sin cuotas prematch |
| Magesi – Casric Stars | South-Africa · 1st Division | No | — | — | — | — | — | No | Sin cuotas prematch |
| Upington City – Leicesterfield | South-Africa · 1st Division | No | — | — | — | — | — | No | Sin cuotas prematch |
| Venda FC – Hope FC | South-Africa · 1st Division | No | — | — | — | — | — | No | Sin cuotas prematch |
| Chippa United – Amazulu | South-Africa · Premier Soccer League | Sí (8) | 1.62 | — | — | 1.52 | 1.57 | Sí | Mejor Betano 1.62 |
| Durban City – Marumo Gallants | South-Africa · Premier Soccer League | Sí (8) | 1.60 | — | — | 1.51 | 1.53 | Sí | Mejor Betano 1.60 |
| Kaizer Chiefs – TS Galaxy | South-Africa · Premier Soccer League | Sí (8) | 1.44 | — | — | 1.39 | 1.44 | Sí | Mejor Betano 1.44 |
| Kruger United – Siwelele | South-Africa · Premier Soccer League | Sí (8) | 1.50 | — | — | 1.44 | 1.57 | Sí | Mejor Bet365 1.57 |
| Mamelodi Sundowns – Sekhukhune United | South-Africa · Premier Soccer League | No | — | — | — | — | — | No | Sin cuotas prematch |
| Stellenbosch – Milford FC | South-Africa · Premier Soccer League | Sí (8) | 1.62 | — | — | 1.54 | 1.53 | Sí | Mejor Betano 1.62 |
| Europa Fc – Malaga | Spain · Copa del Rey | Sí (8) | 1.38 | — | — | 1.33 | 1.33 | Sí | Mejor Betano 1.38 |
| Zamora – Real Betis | Spain · Copa del Rey | Sí (8) | 1.32 | — | — | 1.26 | sin HT | Sí | Mejor Betano 1.32 |
| Antequera – Villarreal | Spain · Copa del Rey | Sí (8) | 1.30 | — | — | 1.24 | 1.25 | Sí | Mejor Betano 1.30 |
| FC Cartagena – Sevilla | Spain · Copa del Rey | Sí (8) | 1.30 | — | — | 1.22 | 1.28 | Sí | Mejor Betano 1.30 |
| Zaragoza – Barcelona | Spain · Copa del Rey | Sí (8) | 1.15 | — | — | 1.10 | 1.14 | Sí | Mejor Betano 1.15 |
| Merreikh Kosti – Al Merreikh El Obeid | Sudan · Sudani Premier League | No | — | — | — | — | — | No | Sin cuotas prematch |
| Al Zamala Umm Ruwaba – Al Hilal Manaqil | Sudan · Sudani Premier League | No | — | — | — | — | — | No | Sin cuotas prematch |
| Al-Ahly Merowe – Al Hilal Karima | Sudan · Sudani Premier League | No | — | — | — | — | — | No | Sin cuotas prematch |
| Al Saham Ad Damer – Al Fallah | Sudan · Sudani Premier League | No | — | — | — | — | — | No | Sin cuotas prematch |
| Ayutthaya FC – Bangkapi | Thailand · FA Cup | No | — | — | — | — | — | No | Sin cuotas prematch |
| Chiangrai United – Mahasarakham United | Thailand · FA Cup | No | — | — | — | — | — | No | Sin cuotas prematch |
| Phetchaburi – Khon Kaen United | Thailand · FA Cup | No | — | — | — | — | — | No | Sin cuotas prematch |
| Prachuap – Nakhon Phanom United | Thailand · FA Cup | No | — | — | — | — | — | No | Sin cuotas prematch |
| Sisaket United – Samui United | Thailand · FA Cup | No | — | — | — | — | — | No | Sin cuotas prematch |
| Udon Banjan United – Phitsanulok | Thailand · FA Cup | No | — | — | — | — | — | No | Sin cuotas prematch |
| Ariana – Bouchamma | Tunisia · Ligue 2 | Sí (5) | 1.44 | — | — | 1.40 | sin HT | Sí | Mejor Betano 1.44 |
| CO Medenine – Stade Gabesien | Tunisia · Ligue 2 | No | — | — | — | — | — | No | Sin cuotas prematch |
| EGS Gafsa – Kalaâ Sport | Tunisia · Ligue 2 | No | — | — | — | — | — | No | Sin cuotas prematch |
| JS Kairouanaise – Redeyef | Tunisia · Ligue 2 | No | — | — | — | — | — | No | Sin cuotas prematch |
| AS Kasserine – Ksour Essef | Tunisia · Ligue 2 | No | — | — | — | — | — | No | Sin cuotas prematch |
| Moknine – Korba | Tunisia · Ligue 2 | No | — | — | — | — | — | No | Sin cuotas prematch |
| Olympique du Kef – Jendouba Sport | Tunisia · Ligue 2 | No | — | — | — | — | — | No | Sin cuotas prematch |
| Kitara – NEC | Uganda · Premier League | No | — | — | — | — | — | No | Sin cuotas prematch |
| UPDF – Kigezi HomeBoyz | Uganda · Premier League | No | — | — | — | — | — | No | Sin cuotas prematch |
| Express – URA | Uganda · Premier League | No | — | — | — | — | — | No | Sin cuotas prematch |
| Bahamas W – British Virgin Islands W | World · Friendlies Women | No | — | — | — | — | — | No | Sin cuotas prematch |
| Aston Villa U21 – Borussia Dortmund II | World · Premier League International Cup | No | — | — | — | — | — | No | Sin cuotas prematch |

Leyenda: «—» la casa no figura en la respuesta del proveedor para ese partido; «sin HT» figura pero sin el mercado HT; «HT sin O0.5» publica el mercado HT sin la línea Over 0,5. Nada de esto prueba que la casa no ofrezca el mercado: solo describe lo que API-Football devolvió.
