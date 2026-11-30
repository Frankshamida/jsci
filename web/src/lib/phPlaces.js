// Province names, spelled one way everywhere: the events list groups on
// them, and "Cebu" and "cebu province" would otherwise read as two places.
export const PH_PROVINCES = [
  'Abra', 'Agusan del Norte', 'Agusan del Sur', 'Aklan', 'Albay', 'Antique', 'Apayao', 'Aurora',
  'Basilan', 'Bataan', 'Batanes', 'Batangas', 'Benguet', 'Biliran', 'Bohol', 'Bukidnon', 'Bulacan',
  'Cagayan', 'Camarines Norte', 'Camarines Sur', 'Camiguin', 'Capiz', 'Catanduanes', 'Cavite', 'Cebu',
  'Cotabato', 'Davao de Oro', 'Davao del Norte', 'Davao del Sur', 'Davao Occidental', 'Davao Oriental',
  'Dinagat Islands', 'Eastern Samar', 'Guimaras', 'Ifugao', 'Ilocos Norte', 'Ilocos Sur', 'Iloilo',
  'Isabela', 'Kalinga', 'La Union', 'Laguna', 'Lanao del Norte', 'Lanao del Sur', 'Leyte',
  'Maguindanao del Norte', 'Maguindanao del Sur', 'Marinduque', 'Masbate', 'Metro Manila',
  'Misamis Occidental', 'Misamis Oriental', 'Mountain Province', 'Negros Occidental', 'Negros Oriental',
  'Northern Samar', 'Nueva Ecija', 'Nueva Vizcaya', 'Occidental Mindoro', 'Oriental Mindoro',
  'Palawan', 'Pampanga', 'Pangasinan', 'Quezon', 'Quirino', 'Rizal', 'Romblon', 'Samar', 'Sarangani',
  'Siquijor', 'Sorsogon', 'South Cotabato', 'Southern Leyte', 'Sultan Kudarat', 'Sulu', 'Surigao del Norte',
  'Surigao del Sur', 'Tarlac', 'Tawi-Tawi', 'Zambales', 'Zamboanga del Norte', 'Zamboanga del Sur',
  'Zamboanga Sibugay',
];

// Cities people type, and the province each sits in. Used to read a place
// out of a sentence (lib/eventJoy) - not a full list, the common ones.
export const PH_CITY_PROVINCE = {
  'Cebu City': 'Cebu', Mandaue: 'Cebu', 'Lapu-Lapu': 'Cebu', Talisay: 'Cebu', Danao: 'Cebu', Carcar: 'Cebu', Toledo: 'Cebu', Naga: 'Cebu', Minglanilla: 'Cebu', Consolacion: 'Cebu', Liloan: 'Cebu', Moalboal: 'Cebu', Bogo: 'Cebu',
  Ormoc: 'Leyte', Tacloban: 'Leyte', Baybay: 'Leyte', Palo: 'Leyte', Maasin: 'Southern Leyte',
  Tagbilaran: 'Bohol', Panglao: 'Bohol', Dumaguete: 'Negros Oriental', Bacolod: 'Negros Occidental',
  'Iloilo City': 'Iloilo', 'Davao City': 'Davao del Sur', 'Cagayan de Oro': 'Misamis Oriental', 'General Santos': 'South Cotabato',
  'Zamboanga City': 'Zamboanga del Sur', 'Puerto Princesa': 'Palawan', Baguio: 'Benguet',
  Manila: 'Metro Manila', 'Quezon City': 'Metro Manila', Makati: 'Metro Manila', Pasig: 'Metro Manila', Taguig: 'Metro Manila',
};
