// Names, cities and words of the generated data, by region.
// Phone numbers use ranges kept for fiction where the country has one (France: 06 39 98, United States: 555-01).

const pair = (text) => text.split(" ").map((one) => one.split("/"));

const LATIN = {
	companies: ["Atlas", "Horizon", "Delta", "Nova", "Zenith", "Oasis", "Altitude", "Boreal", "Mosaic", "Cedar"],
};

export const REGIONS = {
	ma: {
		first: "Amina Youssef Salma Omar Khadija Mehdi Nadia Karim Imane Hamza Sara Rachid Hajar Anas Zineb Tarik Meryem Bilal Loubna Ayoub".split(" "),
		last: "Benali Alaoui Idrissi Amrani Tazi Bennani Chraibi Fassi Berrada Lahlou Kettani Naciri Ouazzani Sabri Mansouri Haddad Filali Zerouali".split(" "),
		country: ["Maroc", "MA"],
		currency: "MAD",
		cities: [["Casablanca", "20250"], ["Rabat", "10000"], ["Marrakech", "40000"], ["Fès", "30000"], ["Tanger", "90000"], ["Agadir", "80000"], ["Meknès", "50000"], ["Oujda", "60000"], ["Tétouan", "93000"], ["Kénitra", "14000"]],
		streets: ["Rue Ibn Sina", "Avenue Hassan II", "Boulevard Zerktouni", "Rue Al Massira", "Avenue Mohammed V", "Rue des Orangers"],
		phone: () => "+2126000#####",
		companies: LATIN.companies,
		suffixes: ["SARL", "SA", "Services", "Distribution"],
	},
	ar: {
		// written in Arabic / as it appears in an e-mail address
		first: pair("أمينة/amina يوسف/youssef سلمى/salma عمر/omar خديجة/khadija مهدي/mehdi نادية/nadia كريم/karim إيمان/imane حمزة/hamza سارة/sara رشيد/rachid هاجر/hajar أنس/anas زينب/zineb طارق/tarik مريم/meryem بلال/bilal"),
		last: pair("بنعلي/benali العلوي/alaoui الإدريسي/idrissi العمراني/amrani التازي/tazi بناني/bennani الشرايبي/chraibi الفاسي/fassi برادة/berrada لحلو/lahlou الناصري/naciri الصبري/sabri المنصوري/mansouri حداد/haddad"),
		country: ["المغرب", "MA"],
		currency: "MAD",
		cities: [["الدار البيضاء", "20250"], ["الرباط", "10000"], ["مراكش", "40000"], ["فاس", "30000"], ["طنجة", "90000"], ["أكادير", "80000"], ["مكناس", "50000"], ["وجدة", "60000"]],
		streets: ["شارع محمد الخامس", "شارع الحسن الثاني", "زنقة ابن سينا", "شارع المسيرة", "زنقة البرتقال"],
		phone: () => "+2126000#####",
		companies: ["الأطلس", "الأفق", "الواحة", "النور", "الأمل", "المستقبل"],
		suffixes: ["للخدمات", "للتوزيع", "للتجارة"],
	},
	fr: {
		first: "Camille Lucas Léa Hugo Manon Louis Chloé Jules Inès Nathan Emma Gabriel Zoé Arthur Élodie Paul Sarah Antoine Julie Mathis".split(" "),
		last: "Martin Bernard Dubois Petit Robert Richard Durand Moreau Laurent Simon Michel Lefèvre Leroy Roux Fournier Girard Bonnet Lambert".split(" "),
		country: ["France", "FR"],
		currency: "EUR",
		cities: [["Paris", "75011"], ["Lyon", "69002"], ["Marseille", "13001"], ["Toulouse", "31000"], ["Nantes", "44000"], ["Lille", "59000"], ["Bordeaux", "33000"], ["Strasbourg", "67000"], ["Rennes", "35000"], ["Nice", "06000"]],
		streets: ["Rue de la République", "Avenue Victor Hugo", "Rue des Lilas", "Boulevard Voltaire", "Rue Pasteur", "Place du Marché"],
		phone: () => "+3363998####",
		companies: LATIN.companies,
		suffixes: ["SARL", "SAS", "Conseil", "Services"],
	},
	us: {
		first: "Emma Liam Olivia Noah Ava James Sophia Lucas Mia Henry Grace Jack Ella Daniel Lily Samuel Chloe David Hannah Ryan".split(" "),
		last: "Smith Johnson Brown Miller Davis Wilson Anderson Taylor Moore Jackson Harris Clark Lewis Walker Young King Wright Hill".split(" "),
		country: ["United States", "US"],
		currency: "USD",
		cities: [["New York", "10001", "212"], ["Chicago", "60601", "312"], ["Austin", "78701", "512"], ["Seattle", "98101", "206"], ["Denver", "80202", "303"], ["Boston", "02108", "617"], ["Miami", "33130", "305"], ["Portland", "97201", "503"], ["Atlanta", "30303", "404"], ["Phoenix", "85004", "602"]],
		streets: ["Main Street", "Oak Avenue", "Maple Street", "Park Avenue", "Lake Drive", "Cedar Lane"],
		phone: ([, , area]) => `+1${area}55501##`,
		companies: LATIN.companies,
		suffixes: ["Inc.", "LLC", "Group", "Services"],
	},
};

const FRENCH = {
	jobs: ["Comptable", "Développeur", "Responsable commercial", "Assistante de direction", "Technicien", "Chef de projet", "Designer", "Acheteur", "Analyste"],
	departments: ["Finance", "Informatique", "Ventes", "Marketing", "Ressources humaines", "Logistique", "Support"],
	products: ["T-shirt en coton", "Lampe de bureau", "Sac à dos", "Casque audio", "Chaise pliante", "Bouteille isotherme", "Clavier sans fil", "Carnet A5", "Montre", "Tapis berbère", "Théière", "Souris"],
	colors: ["rouge", "bleu", "vert", "noir", "blanc", "jaune", "gris", "orange"],
};

export const WORDS = {
	fr: FRENCH,
	ma: FRENCH,
	ar: {
		jobs: ["محاسب", "مطور", "مدير مبيعات", "مساعدة إدارية", "تقني", "مدير مشروع", "مصمم", "محلل"],
		departments: ["المالية", "المعلوميات", "المبيعات", "التسويق", "الموارد البشرية", "اللوجستيك", "الدعم"],
		products: ["قميص قطني", "مصباح مكتب", "حقيبة ظهر", "سماعات", "كرسي قابل للطي", "قارورة حافظة للحرارة", "لوحة مفاتيح", "دفتر", "ساعة", "إبريق شاي"],
		colors: ["أحمر", "أزرق", "أخضر", "أسود", "أبيض", "أصفر", "رمادي", "برتقالي"],
	},
	us: {
		jobs: ["Accountant", "Developer", "Sales manager", "Office assistant", "Technician", "Project manager", "Designer", "Buyer", "Analyst"],
		departments: ["Finance", "IT", "Sales", "Marketing", "Human resources", "Logistics", "Support"],
		products: ["Cotton T-shirt", "Desk lamp", "Backpack", "Headphones", "Folding chair", "Insulated bottle", "Wireless keyboard", "A5 notebook", "Watch", "Wool rug", "Teapot", "Mouse"],
		colors: ["red", "blue", "green", "black", "white", "yellow", "grey", "orange"],
	},
};

export const LOREM = "lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat".split(" ");
