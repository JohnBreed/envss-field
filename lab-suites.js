/* lab-suites.js (feat/lab-suites, 3 Dec 2026 AWST): lab SUITES as a contaminant choice, with a sub-menu of the analytes to report.
   - The chain of custody shows the SUITE (one column per suite). Spreadsheets, reports and the validation report show the ANALYTES ticked inside it.
   - A sample keeps: labSuites = [{code, name, analytes: [analyte ids]}]  (what the lab sees)
                     analyses  = [{code: <analyte id = CAS>, name, cas, suite: <suite code>, srs?}]  (what we report; same shape as before + suite/cas)
                     contaminantId = first suite code (so flow tolerance, titles and older code keep working)
   - Samples without labSuites behave exactly as before. Data source: Marisabel's suite spreadsheet (2 Dec 2026); limits from the SWA WEL list.
   - Purely additive: needs no SQL (the sample payload is free-form JSON). */
(function (root) {
  "use strict";
  var DATA = {"version": "2026-12-03a", "source": "Marisabel Cuspoca's suite spreadsheet (2 Dec 2026); limits checked against the Safe Work Australia WEL list (Nov 2025 edition; Nov 2026 edition changes no VOC)", "suites": [{"code": "LS-VOC1", "name": "VOC Air Suite 1", "analytes": ["71-43-2", "79-01-6", "108-10-1", "108-88-3", "100-41-4", "108-38-3", "95-47-6", "108-83-8"], "src": "Sheet \"VOC Air Suite 1\""}, {"code": "LS-VOC2", "name": "VOC Air Suite 2", "analytes": ["67-64-1", "107-13-1", "110-54-3", "78-93-3", "141-78-6", "107-06-2", "71-43-2", "56-23-5", "110-82-7", "140-88-5", "79-01-6", "123-91-1", "106-89-8", "108-10-1", "108-88-3", "123-86-4", "127-18-4", "108-90-7", "100-41-4", "108-38-3", "111-84-2", "108-94-1", "100-42-5", "95-47-6", "98-82-8", "108-83-8", "98-83-9", "124-18-5", "100-44-7", "112-40-3", "91-20-3"], "src": "Sheet \"VOC Air Suite 2\""}, {"code": "LS-VOC3", "name": "VOC Air Suite 3", "analytes": ["67-64-1", "75-35-4", "107-13-1", "1634-04-4", "156-60-5", "96-14-0", "110-54-3", "75-34-3", "78-93-3", "156-59-2", "141-78-6", "594-20-7", "74-97-5", "67-66-3", "96-37-7", "71-55-6", "107-06-2", "563-58-6", "71-43-2", "56-23-5", "110-82-7", "589-34-4", "140-88-5", "142-82-5", "79-01-6", "78-87-5", "123-91-1", "75-27-4", "106-89-8", "108-87-2", "108-10-1", "10061-01-5", "10061-02-6", "108-88-3", "79-00-5", "563-80-4", "111-65-9", "124-48-1", "123-86-4", "127-18-4", "106-93-4", "108-90-7", "630-20-6", "100-41-4", "108-38-3", "111-84-2", "108-94-1", "100-42-5", "95-47-6", "75-25-2", "79-34-5", "98-82-8", "96-18-4", "108-86-1", "103-65-1", "95-49-8", "108-83-8", "106-43-4", "108-67-8", "98-83-9", "124-18-5", "98-06-6", "95-63-6", "135-98-8", "541-73-1", "100-44-7", "106-46-7", "99-87-6", "95-50-1", "104-51-8", "96-12-8", "112-40-3", "120-82-1", "91-20-3", "87-68-3", "87-61-6"], "src": "Sheet \"VOC Air Suite 3\""}, {"code": "LS-VOC4", "name": "VOC Air Suite 4", "analytes": ["67-64-1", "75-05-8", "60-29-7", "75-35-4", "107-13-1", "76-13-1", "75-09-2", "1634-04-4", "156-60-5", "107-12-0", "96-14-0", "110-54-3", "75-34-3", "126-99-8", "78-93-3", "156-59-2", "141-78-6", "96-33-3", "594-20-7", "74-97-5", "67-66-3", "96-37-7", "71-55-6", "109-69-3", "107-06-2", "563-58-6", "71-43-2", "56-23-5", "110-82-7", "589-34-4", "140-88-5", "142-82-5", "79-01-6", "78-87-5", "123-91-1", "74-95-3", "80-62-6", "75-27-4", "106-89-8", "108-87-2", "108-10-1", "10061-01-5", "10061-02-6", "108-88-3", "79-00-5", "97-63-2", "563-80-4", "142-28-9", "111-65-9", "124-48-1", "123-86-4", "127-18-4", "106-93-4", "108-90-7", "630-20-6", "100-41-4", "108-38-3", "141-32-2", "111-84-2", "108-94-1", "100-42-5", "95-47-6", "75-25-2", "1476-11-5", "79-34-5", "110-57-6", "98-82-8", "96-18-4", "108-86-1", "103-65-1", "95-49-8", "108-83-8", "106-43-4", "108-67-8", "98-83-9", "124-18-5", "98-06-6", "95-63-6", "135-98-8", "541-73-1", "100-44-7", "106-46-7", "99-87-6", "95-50-1", "104-51-8", "98-95-3", "96-12-8", "112-40-3", "120-82-1", "91-20-3", "87-68-3", "87-61-6"], "src": "Sheet \"VOC Air Suite 4\""}, {"code": "LS-ALC", "name": "VOC Alcohols Full Suite", "analytes": ["67-56-1", "64-17-5", "67-63-0", "71-23-8", "78-92-2", "78-83-1", "71-36-3", "123-51-3", "108-11-2", "123-42-2"], "src": "Sheet \"VOC Alcohols Full Suite\""}, {"code": "LS-ISO", "name": "Isocyanates", "analytes": ["822-06-0", "584-84-9", "91-08-7", "101-68-8"], "src": "Sheet \"Isocyanates\""}, {"code": "LS-PAH", "name": "PAH (polycyclic aromatic hydrocarbons)", "analytes": ["91-20-3", "208-96-8", "83-32-9", "86-73-7", "85-01-8", "120-12-7", "206-44-0", "129-00-0", "56-55-3", "218-01-9", "205-99-2", "50-32-8", "193-39-5", "53-70-3", "191-24-2"], "src": "Sheet \"Polycylic Aromatic Hydrocarbons\""}], "analytes": [{"id": "71-43-2", "name": "Benzene", "cas": "71-43-2", "twa": 1.0, "stel": null, "unit": "ppm", "srs": "BNZ"}, {"id": "79-01-6", "name": "Trichloroethene (TCE, Trichloroethylene)", "cas": "79-01-6", "twa": 10.0, "stel": 40.0, "unit": "ppm", "srs": "TRI"}, {"id": "108-10-1", "name": "Methyl isobutyl ketone (MIBK)", "cas": "108-10-1", "twa": 20.0, "stel": 75.0, "unit": "ppm", "srs": "MBK"}, {"id": "108-88-3", "name": "Toluene", "cas": "108-88-3", "twa": 20.0, "stel": null, "unit": "ppm", "srs": "TOL"}, {"id": "100-41-4", "name": "Ethylbenzene", "cas": "100-41-4", "twa": 20.0, "stel": null, "unit": "ppm"}, {"id": "108-38-3", "name": "m+p-Xylene", "cas": "108-38-3; 106-42-3", "twa": 80.0, "stel": 150.0, "unit": "ppm", "srs": "XYL"}, {"id": "95-47-6", "name": "o-Xylene", "cas": "95-47-6", "twa": 80.0, "stel": 150.0, "unit": "ppm", "srs": "XYL"}, {"id": "108-83-8", "name": "Diisobutyl Ketone (DIBK)", "cas": "108-83-8", "twa": 25.0, "stel": null, "unit": "ppm", "srs": "DBK"}, {"id": "67-64-1", "name": "Acetone", "cas": "67-64-1", "twa": 250.0, "stel": 500.0, "unit": "ppm", "srs": "ACT"}, {"id": "107-13-1", "name": "Acrylonitrile", "cas": "107-13-1", "twa": null, "stel": null, "unit": "ppm", "flag": "NTGC: no WEL"}, {"id": "110-54-3", "name": "Hexane", "cas": "110-54-3", "twa": 50.0, "stel": null, "unit": "ppm", "srs": "HEX"}, {"id": "78-93-3", "name": "Methyl Ethyl Ketone (MEK)", "cas": "78-93-3", "twa": 200.0, "stel": 300.0, "unit": "ppm", "srs": "MEK"}, {"id": "141-78-6", "name": "Ethyl acetate", "cas": "141-78-6", "twa": 200.0, "stel": 400.0, "unit": "ppm", "srs": "ETA"}, {"id": "107-06-2", "name": "1,2-Dichloroethane (1,2-DCA)", "cas": "107-06-2", "twa": null, "stel": null, "unit": "ppm", "flag": "NTGC: no WEL"}, {"id": "56-23-5", "name": "Carbon Tetrachloride (TCM)", "cas": "56-23-5", "twa": 0.1, "stel": 5.0, "unit": "ppm"}, {"id": "110-82-7", "name": "Cyclohexane", "cas": "110-82-7", "twa": 100.0, "stel": null, "unit": "ppm"}, {"id": "140-88-5", "name": "Ethyl acrylate", "cas": "140-88-5", "twa": 2.0, "stel": 5.0, "unit": "ppm"}, {"id": "123-91-1", "name": "1,4-Dioxane (Dioxane)", "cas": "123-91-1", "twa": 5.0, "stel": null, "unit": "ppm"}, {"id": "106-89-8", "name": "Epichlorohydrin", "cas": "106-89-8", "twa": 0.5, "stel": null, "unit": "ppm"}, {"id": "123-86-4", "name": "n-Butyl acetate", "cas": "123-86-4", "twa": 50.0, "stel": 100.0, "unit": "ppm"}, {"id": "127-18-4", "name": "Tetrachloroethene (PCE, Perchloroethylene)", "cas": "127-18-4", "twa": 20.0, "stel": 40.0, "unit": "ppm", "srs": "PCE"}, {"id": "108-90-7", "name": "Chlorobenzene", "cas": "108-90-7", "twa": 5.0, "stel": null, "unit": "ppm"}, {"id": "111-84-2", "name": "Nonane", "cas": "111-84-2", "twa": 200.0, "stel": null, "unit": "ppm"}, {"id": "108-94-1", "name": "Cyclohexanone", "cas": "108-94-1", "twa": 10.0, "stel": 20.0, "unit": "ppm"}, {"id": "100-42-5", "name": "Styrene", "cas": "100-42-5", "twa": 20.0, "stel": 40.0, "unit": "ppm", "srs": "STY"}, {"id": "98-82-8", "name": "Isopropylbenzene (Cumene)", "cas": "98-82-8", "twa": 25.0, "stel": 75.0, "unit": "ppm"}, {"id": "98-83-9", "name": "alpha-Methylstyrene", "cas": "98-83-9", "twa": 50.0, "stel": 100.0, "unit": "ppm"}, {"id": "124-18-5", "name": "Decane", "cas": "124-18-5", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "100-44-7", "name": "Benzyl chloride (α-Chlorotoluene)", "cas": "100-44-7", "twa": 1.0, "stel": null, "unit": "ppm"}, {"id": "112-40-3", "name": "Dodecane", "cas": "112-40-3", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "91-20-3", "name": "Naphthalene (Nap)", "cas": "91-20-3", "twa": 10.0, "stel": null, "unit": "ppm"}, {"id": "75-35-4", "name": "1,1-Dichloroethene (1,1-DCE, 1,1-Dichloroethylene)", "cas": "75-35-4", "twa": 5.0, "stel": 20.0, "unit": "ppm"}, {"id": "1634-04-4", "name": "Methyl tert butyl ether (MTBE)", "cas": "1634-04-4", "twa": 50.0, "stel": null, "unit": "ppm"}, {"id": "156-60-5", "name": "trans-1,2-Dichloroethene (DCE)", "cas": "156-60-5", "twa": 200.0, "stel": null, "unit": "ppm"}, {"id": "96-14-0", "name": "3-Methylpentane", "cas": "96-14-0", "twa": 500.0, "stel": 1000.0, "unit": "ppm"}, {"id": "75-34-3", "name": "1,1-Dichloroethane (1,1-DCA)", "cas": "75-34-3", "twa": 100.0, "stel": null, "unit": "ppm"}, {"id": "156-59-2", "name": "cis-1,2-Dichloroethene (cis-1,2-DCE)", "cas": "156-59-2", "twa": 200.0, "stel": null, "unit": "ppm"}, {"id": "594-20-7", "name": "2,2-Dichloropropane", "cas": "594-20-7", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "74-97-5", "name": "Bromochloromethane (Chlorobromomethane)", "cas": "74-97-5", "twa": 200.0, "stel": null, "unit": "ppm"}, {"id": "67-66-3", "name": "Chloroform", "cas": "67-66-3", "twa": 0.5, "stel": null, "unit": "ppm"}, {"id": "96-37-7", "name": "Methylcyclopentane", "cas": "96-37-7", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "71-55-6", "name": "1,1,1-Trichloroethane (1,1,1-TCA, Methyl chloroform)", "cas": "71-55-6", "twa": 100.0, "stel": 200.0, "unit": "ppm", "srs": "TCE"}, {"id": "563-58-6", "name": "1,1-Dichloropropene", "cas": "563-58-6", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "589-34-4", "name": "3-Methylhexane", "cas": "589-34-4", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "142-82-5", "name": "Heptane", "cas": "142-82-5", "twa": 400.0, "stel": 500.0, "unit": "ppm", "srs": "HEP"}, {"id": "78-87-5", "name": "1,2-Dichloropropane", "cas": "78-87-5", "twa": 75.0, "stel": 110.0, "unit": "ppm"}, {"id": "75-27-4", "name": "Bromodichloromethane", "cas": "75-27-4", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "108-87-2", "name": "Methylcyclohexane", "cas": "108-87-2", "twa": 200.0, "stel": null, "unit": "ppm"}, {"id": "10061-01-5", "name": "cis-1,3-Dichloropropene", "cas": "10061-01-5", "twa": 1.0, "stel": null, "unit": "ppm"}, {"id": "10061-02-6", "name": "trans-1,3-Dichloropropene (DCP)", "cas": "10061-02-6", "twa": 1.0, "stel": null, "unit": "ppm"}, {"id": "79-00-5", "name": "1,1,2-Trichloroethane (1,1,2-TCA)", "cas": "79-00-5", "twa": 10.0, "stel": null, "unit": "ppm"}, {"id": "563-80-4", "name": "Methyl isopropyl ketone (MIPK)", "cas": "563-80-4", "twa": 20.0, "stel": null, "unit": "ppm"}, {"id": "111-65-9", "name": "Octane", "cas": "111-65-9", "twa": 300.0, "stel": 375.0, "unit": "ppm", "srs": "OCT"}, {"id": "124-48-1", "name": "Dibromochloromethane", "cas": "124-48-1", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "106-93-4", "name": "1,2-Dibromoethane", "cas": "106-93-4", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "630-20-6", "name": "1,1,1,2-Tetrachloroethane", "cas": "630-20-6", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "75-25-2", "name": "Bromoform", "cas": "75-25-2", "twa": 0.5, "stel": null, "unit": "ppm", "srs": "BRO"}, {"id": "79-34-5", "name": "1,1,2,2-Tetrachloroethane (TeCA)", "cas": "79-34-5", "twa": 1.0, "stel": null, "unit": "ppm"}, {"id": "96-18-4", "name": "1,2,3-Trichloropropane (TCP)", "cas": "96-18-4", "twa": 10.0, "stel": null, "unit": "ppm"}, {"id": "108-86-1", "name": "Bromobenzene", "cas": "108-86-1", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "103-65-1", "name": "n-Propylbenzene", "cas": "103-65-1", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "95-49-8", "name": "2-Chlorotoluene (o-Chlorotoluene)", "cas": "95-49-8", "twa": 50.0, "stel": null, "unit": "ppm"}, {"id": "106-43-4", "name": "4-Chlorotoluene", "cas": "106-43-4", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "108-67-8", "name": "1,3,5-Trimethylbenzene", "cas": "108-67-8", "twa": 20.0, "stel": null, "unit": "ppm"}, {"id": "98-06-6", "name": "tert-Butylbenzene", "cas": "98-06-6", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "95-63-6", "name": "1,2,4-Trimethylbenzene", "cas": "95-63-6", "twa": 20.0, "stel": null, "unit": "ppm"}, {"id": "135-98-8", "name": "s-butylbenzene", "cas": "135-98-8", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "541-73-1", "name": "1,3-Dichlorobenzene", "cas": "541-73-1", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "106-46-7", "name": "1,4-Dichlorobenzene (p-Dichlorobenzene)", "cas": "106-46-7", "twa": 2.0, "stel": 10.0, "unit": "ppm"}, {"id": "99-87-6", "name": "4-Isopropyltoluene", "cas": "99-87-6", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "95-50-1", "name": "1,2-Dichlorobenzene (o-Dichlorobenzene)", "cas": "95-50-1", "twa": 25.0, "stel": 50.0, "unit": "ppm"}, {"id": "104-51-8", "name": "n-Butyl benzene", "cas": "104-51-8", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "96-12-8", "name": "1,2-Dibromo-3-chloropropane (DBCP)", "cas": "96-12-8", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "120-82-1", "name": "1,2,4-Trichlorobenzene", "cas": "120-82-1", "twa": null, "stel": null, "unit": "ppm", "flag": "Peak limit 5 ppm"}, {"id": "87-68-3", "name": "Hexachlorobutadiene (HCBD)", "cas": "87-68-3", "twa": 0.02, "stel": null, "unit": "ppm"}, {"id": "87-61-6", "name": "1,2,3-Trichlorobenzene", "cas": "87-61-6", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "75-05-8", "name": "Acetonitrile", "cas": "75-05-8", "twa": 20.0, "stel": null, "unit": "ppm"}, {"id": "60-29-7", "name": "Diethyl ether (Ethyl ether)", "cas": "60-29-7", "twa": 400.0, "stel": 500.0, "unit": "ppm"}, {"id": "76-13-1", "name": "1,1,2-Trichloro-1,2,2-trifluoroethane (Freon-113)", "cas": "76-13-1", "twa": 1000.0, "stel": 1250.0, "unit": "ppm"}, {"id": "75-09-2", "name": "Methylene chloride (DCM; Dichloromethane)", "cas": "75-09-2", "twa": 50.0, "stel": null, "unit": "ppm", "srs": "MNC"}, {"id": "107-12-0", "name": "Propionitrile", "cas": "107-12-0", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "126-99-8", "name": "Chloroprene", "cas": "126-99-8", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "96-33-3", "name": "Methyl acrylate", "cas": "96-33-3", "twa": 2.0, "stel": null, "unit": "ppm"}, {"id": "109-69-3", "name": "1-Chlorobutane", "cas": "109-69-3", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "74-95-3", "name": "Dibromomethane", "cas": "74-95-3", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "80-62-6", "name": "Methyl methacrylate (MMA)", "cas": "80-62-6", "twa": 50.0, "stel": 100.0, "unit": "ppm"}, {"id": "97-63-2", "name": "Ethyl methacrylate", "cas": "97-63-2", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "142-28-9", "name": "1,3-Dichloropropane", "cas": "142-28-9", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "141-32-2", "name": "n-Butyl acrylate", "cas": "141-32-2", "twa": 1.0, "stel": 5.0, "unit": "ppm"}, {"id": "1476-11-5", "name": "cis-1,4-Dichlorobutene", "cas": "1476-11-5", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "110-57-6", "name": "trans-1,4-Dichlorobutene", "cas": "110-57-6", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "98-95-3", "name": "Nitrobenzene", "cas": "98-95-3", "twa": 1.0, "stel": null, "unit": "ppm"}, {"id": "67-56-1", "name": "Methanol (Methyl alcohol)", "cas": "67-56-1", "twa": 100.0, "stel": null, "unit": "ppm"}, {"id": "64-17-5", "name": "Ethanol (Ethyl alcohol)", "cas": "64-17-5", "twa": 200.0, "stel": 800.0, "unit": "ppm", "srs": "ETL"}, {"id": "67-63-0", "name": "Isopropyl Alcohol", "cas": "67-63-0", "twa": 200.0, "stel": 400.0, "unit": "ppm", "srs": "IPA"}, {"id": "71-23-8", "name": "Propyl Alcohol (n-Propyl alcohol)", "cas": "71-23-8", "twa": 200.0, "stel": 250.0, "unit": "ppm", "srs": "NPA"}, {"id": "78-92-2", "name": "sec-Butyl Alcohol", "cas": "78-92-2", "twa": 100.0, "stel": null, "unit": "ppm", "srs": "SBA"}, {"id": "78-83-1", "name": "Isobutyl Alcohol", "cas": "78-83-1", "twa": 50.0, "stel": null, "unit": "ppm", "srs": "IBA"}, {"id": "71-36-3", "name": "Butanol (n-Butyl alcohol)", "cas": "71-36-3", "twa": 20.0, "stel": null, "unit": "ppm", "srs": "NBA"}, {"id": "123-51-3", "name": "Isoamyl Alcohol", "cas": "123-51-3", "twa": 20.0, "stel": 80.0, "unit": "ppm"}, {"id": "108-11-2", "name": "Methyl Isobutyl Carbinol (Methyl Amyl Alcohol)", "cas": "108-11-2", "twa": 25.0, "stel": 40.0, "unit": "ppm"}, {"id": "123-42-2", "name": "Diacetone Alcohol", "cas": "123-42-2", "twa": 20.0, "stel": null, "unit": "ppm"}, {"id": "822-06-0", "name": "1,6-Hexamethylene diisocyanate (1,6-HDI)", "cas": "822-06-0", "twa": 0.02, "stel": 0.07, "unit": "mg/m3", "srs": "ISO", "note": "as NCO; report against STEL"}, {"id": "584-84-9", "name": "Toluene-2,4-diisocyanate (2,4-TDI)", "cas": "584-84-9", "twa": 0.02, "stel": 0.07, "unit": "mg/m3", "srs": "ISO", "note": "as NCO; report against STEL"}, {"id": "91-08-7", "name": "Toluene-2,6-diisocyanate (2,6-TDI)", "cas": "91-08-7", "twa": 0.02, "stel": 0.07, "unit": "mg/m3", "srs": "ISO", "note": "as NCO; report against STEL"}, {"id": "101-68-8", "name": "Methylene diphenyl diisocyanate (4,4-MDI)", "cas": "101-68-8", "twa": 0.02, "stel": 0.07, "unit": "mg/m3", "srs": "ISO", "note": "as NCO; report against STEL"}, {"id": "208-96-8", "name": "Acenaphthylene", "cas": "208-96-8", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "83-32-9", "name": "Acenaphthene", "cas": "83-32-9", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "86-73-7", "name": "Fluorene", "cas": "86-73-7", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "85-01-8", "name": "Phenanthrene", "cas": "85-01-8", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "120-12-7", "name": "Anthracene", "cas": "120-12-7", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "206-44-0", "name": "Fluoranthene", "cas": "206-44-0", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "129-00-0", "name": "Pyrene", "cas": "129-00-0", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "56-55-3", "name": "Benzo(a)anthracene", "cas": "56-55-3", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "218-01-9", "name": "Chrysene", "cas": "218-01-9", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "205-99-2", "name": "Benzo(b,j,k)fluoranthene", "cas": "205-99-2; 205-82-3; 207-08-9", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "50-32-8", "name": "Benzo(a)pyrene", "cas": "50-32-8", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "193-39-5", "name": "Indeno(1,2,3-c,d)pyrene", "cas": "193-39-5", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "53-70-3", "name": "Dibenzo(a,h)anthracene", "cas": "53-70-3", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "191-24-2", "name": "Benzo(g,h,i)perylene", "cas": "191-24-2", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL"}, {"id": "8030-30-6", "name": "Naphtha (Coal Tar)", "cas": "8030-30-6", "twa": null, "stel": null, "unit": "ppm", "flag": "No WEL", "suiteless": true}]};
  var BY_SUITE = {}, BY_ANALYTE = {};
  DATA.suites.forEach(function (s) { BY_SUITE[s.code] = s; });
  DATA.analytes.forEach(function (a) { BY_ANALYTE[a.id] = a; });
  var dbGetter = function () { return root.db; };   /* the app's db is a top-level let, not a window property: field.html hands over a getter (useDb) */
  function dbNow() { try { return dbGetter(); } catch (e) { return null; } }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function norm(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, ""); }
  function fmtNum(n) { return n == null ? "" : String(n); }
  /* "WEL 20 ppm TWA / 150 ppm STEL", "No WEL", ... (SWA WEL; WEL only from 1 Dec 2026) */
  function welText(a) {
    if (!a) return "";
    var u = a.unit === "mg/m3" ? " mg/m³" : " ppm", parts = [];
    if (a.twa != null) parts.push(fmtNum(a.twa) + u + " TWA");
    if (a.stel != null) parts.push(fmtNum(a.stel) + u + " STEL");
    if (parts.length) return "WEL " + parts.join(" / ");
    return a.flag || "No WEL";
  }
  function suites() { return DATA.suites.slice(); }
  function suite(code) { return BY_SUITE[code] || null; }
  function analyte(id) { return BY_ANALYTE[id] || null; }
  function suiteAnalytes(code) { var s = BY_SUITE[code]; return s ? s.analytes.map(analyte).filter(Boolean) : []; }
  function suitesWith(id) { return DATA.suites.filter(function (s) { return s.analytes.indexOf(id) >= 0; }); }
  function isSuiteCode(code) { return !!BY_SUITE[String(code || "")]; }
  function labSuitesOf(t) { return t && Array.isArray(t.labSuites) ? t.labSuites : []; }

  /* merge the suites into the contaminant catalog as pseudo-contaminants, so contam(t.contaminantId) still resolves (name on the CoC, flow tolerance). Merge only. */
  function mergeCatalog(db) {
    if (!db || !db.catalogs) return;
    var list = db.catalogs.contaminants = db.catalogs.contaminants || [];
    DATA.suites.forEach(function (s) {
      var rec = { id: s.code, code: s.code, name: s.name, kind: "airborne", labSuite: true, equipment: "", headHint: "", defaultFlow: null, flowTolPct: 5, unit: "", twa: null, stel: null, peak: null, adj: null, active: "Y" };
      var i = list.findIndex(function (c) { return c && (c.code === s.code || c.id === s.code); });
      if (i >= 0) list[i] = Object.assign({}, list[i], rec); else list.push(rec);
    });
    db.catalogs._labSuitesVersion = DATA.version;
  }

  function syncContaminantId(t) {
    var ls = labSuitesOf(t);
    if (ls.length) t.contaminantId = ls[0].code;
    else t.contaminantId = (t.analyses && t.analyses[0] && t.analyses[0].code) || "";
  }
  /* set (or replace) the analytes picked from one suite on a sample. No analytes = remove the suite. */
  function apply(t, code, ids) {
    var s = BY_SUITE[code]; if (!t || !s) return false;
    ids = (ids || []).filter(function (id) { return s.analytes.indexOf(id) >= 0; });
    ids = s.analytes.filter(function (id) { return ids.indexOf(id) >= 0; });   /* keep the suite's own order, no duplicates */
    if (!Array.isArray(t.analyses)) t.analyses = [];
    t.analyses = t.analyses.filter(function (a) { return !(a && a.suite === code); });
    var ls = labSuitesOf(t).filter(function (x) { return x.code !== code; });
    if (ids.length) {
      ls.push({ code: code, name: s.name, analytes: ids.slice() });
      ids.forEach(function (id) { var a = BY_ANALYTE[id]; var rec = { code: id, name: a.name, cas: a.cas, suite: code }; if (a.srs) rec.srs = a.srs; t.analyses.push(rec); });
    }
    t.labSuites = ls;
    try { var d0 = dbNow(); if (d0 && d0.catalogs && !(d0.catalogs.contaminants || []).some(function (c) { return c && c.code === code; })) mergeCatalog(d0); } catch (e) {}
    syncContaminantId(t);
    return true;
  }
  function remove(t, code) { return apply(t, code, []); }
  /* short text for kit lines: "VOC Air Suite 3 (Xylene, Ethylbenzene +3)" + any plain analyses */
  function kitNames(t, max) {
    max = max || 4;
    var out = labSuitesOf(t).map(function (l) {
      var n = l.analytes.map(function (id) { var a = BY_ANALYTE[id]; return a ? a.name : id; });
      return l.name + " (" + n.slice(0, max).join(", ") + (n.length > max ? " +" + (n.length - max) : "") + ")";
    });
    ((t && t.analyses) || []).forEach(function (a) { if (a && !a.suite) out.push(a.name || a.code); });
    return out.filter(Boolean);
  }
  /* what goes on the CoC: one code per suite, plus the plain analyses that are not from a suite */
  function cocCodes(t) {
    var out = [];
    ((t && t.analyses) || []).forEach(function (a) {
      var c = String(a && (a.suite || a.code) || "").toUpperCase();
      if (c && out.indexOf(c) < 0) out.push(c);
    });
    return out;
  }
  /* what reports and spreadsheets show: the analytes ticked (suite members by name, others as before) */
  function analyteNames(t) { return ((t && t.analyses) || []).map(function (a) { return a && (a.name || a.code); }).filter(Boolean); }
  function summary(t) {
    return labSuitesOf(t).map(function (x) { return x.name + ": " + x.analytes.map(function (id) { var a = BY_ANALYTE[id]; return a ? a.name : id; }).join(", "); });
  }
  /* analytes most recently picked from this suite on another sample in the same event (to pre-tick) */
  function lastPick(t, code) {
    try {
      var tr = ((dbNow() || {}).trains || []).filter(function (x) { return x && x.id !== t.id && x.eventId === t.eventId && labSuitesOf(x).some(function (l) { return l.code === code; }); });
      tr.sort(function (a, b) { return Number(b.sampleNo || 0) - Number(a.sampleNo || 0); });
      if (!tr.length) return null;
      var l = labSuitesOf(tr[0]).filter(function (x) { return x.code === code; })[0];
      return { ids: l.analytes.slice(), from: tr[0].sampleNo || tr[0].pouch || "" };
    } catch (e) { return null; }
  }
  /* search: suites, then analytes (by name or CAS) with the suites they sit in */
  function search(q) {
    q = norm(q); if (!q) return [];
    var hits = [];
    DATA.suites.forEach(function (s) { if (norm(s.name + s.code).indexOf(q) >= 0) hits.push({ kind: "suite", suite: s }); });
    DATA.analytes.forEach(function (a) {
      if (norm(a.name + a.cas + (a.srs || "")).indexOf(q) >= 0) { var ss = suitesWith(a.id); if (ss.length) hits.push({ kind: "analyte", analyte: a, suites: ss }); }
    });
    return hits;
  }

  /* ---------------- picker UI (phone first: full-screen sheet, 48 px rows, sticky footer) ---------------- */
  var CSS = "#lsOv{position:fixed;inset:0;z-index:9999;background:rgba(5,8,20,.72);display:flex;align-items:flex-end;justify-content:center}" +
    "#lsSheet{background:var(--surf,#1B2547);color:var(--text,#F2F4FA);width:100%;max-width:640px;height:92vh;max-height:92vh;border-radius:16px 16px 0 0;display:flex;flex-direction:column;box-shadow:0 -8px 30px rgba(0,0,0,.5)}" +
    "@media(min-width:700px){#lsOv{align-items:center}#lsSheet{height:84vh;border-radius:16px}}" +
    "#lsHead{padding:14px 16px 8px;border-bottom:1px solid var(--edge,#3E4C7E)}#lsHead h3{margin:0;font-size:19px}#lsHead p{margin:4px 0 0;font-size:13px;opacity:.8}" +
    "#lsTools{padding:8px 16px;display:flex;gap:8px;flex-wrap:wrap;align-items:center}#lsTools input{flex:1 1 180px;min-height:44px;font-size:16px}" +
    "#lsTools button,#lsFoot button,.ls-suite-btn{min-height:44px;border-radius:10px;border:2px solid var(--edge,#3E4C7E);background:transparent;color:inherit;font-weight:700;padding:0 14px;cursor:pointer}" +
    "#lsBody{flex:1;overflow:auto;padding:0 16px 8px;-webkit-overflow-scrolling:touch}" +
    ".ls-suite-btn{display:block;width:100%;text-align:left;margin:8px 0;padding:10px 14px;min-height:56px}.ls-suite-btn small{display:block;font-weight:400;opacity:.8}" +
    ".ls-row{display:flex;align-items:flex-start;gap:12px;padding:10px 4px;min-height:52px;border-bottom:1px solid var(--edge,#3E4C7E);cursor:pointer}" +
    ".ls-row input{width:26px;height:26px;min-height:0;margin-top:2px;flex:none}.ls-row b{font-weight:600}.ls-row small{display:block;opacity:.75;font-size:12px}" +
    ".ls-row.nowel b::after{content:'  no WEL';font-weight:400;font-size:12px;color:#FF9A3D}" +
    "#lsFoot{padding:10px 16px calc(10px + env(safe-area-inset-bottom));display:flex;gap:10px;border-top:1px solid var(--edge,#3E4C7E)}#lsFoot button{flex:1}#lsFoot button.go{background:var(--go,#2F9E7A);border-color:var(--go,#2F9E7A);color:#fff}#lsFoot button:disabled{opacity:.45}" +
    "#lsNote{padding:6px 16px;font-size:13px;color:#FFC27A}" +
    ".ls-chip-row small{display:block;opacity:.8;font-size:12px;margin-top:2px}";
  function ensureCss() { if (document.getElementById("lsCss")) return; var st = document.createElement("style"); st.id = "lsCss"; st.textContent = CSS; document.head.appendChild(st); }
  function closePicker() { var o = document.getElementById("lsOv"); if (o) o.remove(); }
  /* openPicker(t, {suite: code|null, preselect: analyteId|null, onDone: fn}) */
  function openPicker(t, opts) {
    opts = opts || {}; ensureCss(); closePicker();
    var ov = document.createElement("div"); ov.id = "lsOv"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true");
    ov.innerHTML = "<div id='lsSheet'><div id='lsHead'></div><div id='lsTools'></div><div id='lsNote' hidden></div><div id='lsBody'></div><div id='lsFoot'></div></div>";
    document.body.appendChild(ov);
    var head = ov.querySelector("#lsHead"), tools = ov.querySelector("#lsTools"), body = ov.querySelector("#lsBody"), foot = ov.querySelector("#lsFoot"), note = ov.querySelector("#lsNote");
    var cur = null, sel = {}, q = "";
    ov.addEventListener("mousedown", function (e) { if (e.target === ov) closePicker(); });
    function listView() {
      cur = null; q = "";
      head.innerHTML = "<h3>Lab suite</h3><p>Pick the suite the lab will see on the chain of custody. Next you choose which analytes to report.</p>";
      tools.innerHTML = ""; note.hidden = true; foot.innerHTML = "<button type='button' id='lsCancel'>Cancel</button>";
      body.innerHTML = DATA.suites.map(function (s) {
        var on = labSuitesOf(t).some(function (x) { return x.code === s.code; });
        return "<button type='button' class='ls-suite-btn' data-s='" + esc(s.code) + "'>" + esc(s.name) + (on ? " ✓" : "") + "<small>" + s.analytes.length + " analytes" + (on ? " · already on this sample (edit)" : "") + "</small></button>";
      }).join("");
      body.querySelectorAll("[data-s]").forEach(function (b) { b.onclick = function () { pickView(b.getAttribute("data-s"), null); }; });
      ov.querySelector("#lsCancel").onclick = closePicker;
    }
    function pickView(code, pre) {
      cur = BY_SUITE[code]; sel = {}; q = "";
      var existing = labSuitesOf(t).filter(function (x) { return x.code === code; })[0];
      var last = existing ? null : lastPick(t, code);
      if (existing) existing.analytes.forEach(function (id) { sel[id] = true; });
      else if (last) last.ids.forEach(function (id) { sel[id] = true; });
      if (pre && BY_ANALYTE[pre] && cur.analytes.indexOf(pre) >= 0) sel[pre] = true;
      head.innerHTML = "<h3>" + esc(cur.name) + "</h3><p>The lab sees “" + esc(cur.name) + "” on the chain of custody. Tick the analytes to report on.</p>";
      if (last && !existing) { note.hidden = false; note.textContent = "Pre-ticked from sample " + last.from + " on this event. Untick anything you don't need."; } else note.hidden = true;
      tools.innerHTML = "<input id='lsQ' type='search' placeholder='Search " + cur.analytes.length + " analytes' autocomplete='off'><button type='button' id='lsAll'>Select shown</button><button type='button' id='lsNone'>Clear</button>";
      foot.innerHTML = "<button type='button' id='lsBack'>Back</button><button type='button' class='go' id='lsSave'></button>";
      paint();
      ov.querySelector("#lsQ").oninput = function () { q = this.value; paintRows(); };
      ov.querySelector("#lsAll").onclick = function () { shown().forEach(function (a) { sel[a.id] = true; }); paintRows(); };
      ov.querySelector("#lsNone").onclick = function () { sel = {}; paintRows(); };
      ov.querySelector("#lsBack").onclick = listView;
      ov.querySelector("#lsSave").onclick = function () {
        var ids = Object.keys(sel).filter(function (k) { return sel[k]; });
        if (!ids.length) return;
        apply(t, code, ids); closePicker(); if (typeof opts.onDone === "function") opts.onDone();
      };
    }
    function shown() { var n = norm(q); return suiteAnalytes(cur.code).filter(function (a) { return !n || norm(a.name + a.cas + (a.srs || "")).indexOf(n) >= 0; }); }
    function paint() { paintRows(); }
    function paintRows() {
      body.innerHTML = shown().map(function (a) {
        var nowel = a.twa == null && a.stel == null;
        return "<label class='ls-row" + (nowel ? " nowel" : "") + "'><input type='checkbox' data-a='" + esc(a.id) + "'" + (sel[a.id] ? " checked" : "") + "><span><b>" + esc(a.name) + "</b><small>CAS " + esc(a.cas) + " · " + esc(welText(a)) + (a.note ? " · " + esc(a.note) : "") + "</small></span></label>";
      }).join("") || "<p class='muted' style='padding:12px'>No analyte matches.</p>";
      body.querySelectorAll("input[data-a]").forEach(function (c) { c.onchange = function () { sel[c.getAttribute("data-a")] = c.checked; updSave(); }; });
      updSave();
    }
    function updSave() {
      var n = Object.keys(sel).filter(function (k) { return sel[k]; }).length, b = ov.querySelector("#lsSave");
      if (b) { b.disabled = !n; b.textContent = n ? "Save " + n + " analyte" + (n === 1 ? "" : "s") : "Tick at least one"; }
    }
    if (opts.suite && BY_SUITE[opts.suite]) pickView(opts.suite, opts.preselect || null); else listView();
  }

  root.ENVSS_SUITES = { version: DATA.version, data: DATA, suites: suites, suite: suite, analyte: analyte, suiteAnalytes: suiteAnalytes, suitesWith: suitesWith, isSuiteCode: isSuiteCode,
    labSuitesOf: labSuitesOf, mergeCatalog: mergeCatalog, apply: apply, remove: remove, cocCodes: cocCodes, analyteNames: analyteNames, summary: summary, search: search, welText: welText,
    useDb: function (fn) { dbGetter = fn; }, lastPick: lastPick, kitNames: kitNames, syncContaminantId: syncContaminantId, openPicker: openPicker, closePicker: closePicker };
})(typeof window !== "undefined" ? window : globalThis);
