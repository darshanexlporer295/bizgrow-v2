// Public page text. Every claim here is checked against the product code (plan limits from supabase
// plan seed, GST optional on bills, voice languages, store limits). Do not add prices, ratings or
// numbers that the app does not show. Hindi pages are flagged review: true until a native speaker checks them.

export const HOME_EN = {
  id: 'home-en', lang: 'en', path: '/', short: 'Home', inApp: true, alt: 'home-hi',
  title: 'BizGrow: billing, udhar khata and stock app for small shops',
  description: 'Free billing, udhar khata, stock and online store app for Indian shops. Voice helper Chotu. Start free, no ads, your data stays yours.',
  h1: 'Billing, udhar khata and stock for your shop, free to start',
  lede: 'BizGrow is an app for small Indian shops and kirana stores. Make a bill in a few taps, keep a record of what customers owe you, keep your stock list, and share a link to your own online store. It works in your phone browser.',
  sections: [
    { h2: 'What BizGrow does', ul: [
      'Billing: tap the items, choose cash or UPI, and make a bill. You can also make an invoice as a PDF. See the billing page: /billing-app-for-kirana-shop/',
      'Udhar khata: keep a khata for each customer, record what they took and what they paid, and see who owes you. See /udhar-khata-app/',
      'Stock: keep your item list and stock up to date. See /stock-inventory-app/',
      'Online store: share your shop link so customers can see your items and place an order. On the Growth and All Features plans. See /online-store-for-shop/',
      'Chotu voice helper: speak the item and quantity to add it to a bill. Chotu understands Hindi, English, Marathi and Gujarati. See /voice-billing-hindi/',
      'GST is optional: bill without GST, and add GST only when you need it. See /gst-simple-billing/',
    ] },
    { h2: 'Start free', p: [
      'There is a Free plan. Paid plans add more bills, items and people, the online store, udhar reminders, reports and voice. Compare them on the plans page: /plans/',
    ] },
    { h2: 'Your data', p: [
      'BizGrow has no ads. Your shop data stays yours.',
    ] },
  ],
  faq: [
    ['Is BizGrow free?', 'There is a Free plan with monthly limits: 30 bills a month, 50 items and 2 people. Paid plans give more.'],
    ['Does BizGrow work in Hindi?', 'Yes. The app has Hindi, and the Chotu voice helper understands Hindi, English, Marathi and Gujarati.'],
    ['Do I need GST to use it?', 'No. Bills work without GST. You can add a GST percentage and GST number when you need a GST bill.'],
    ['How do I contact BizGrow?', 'Write to revobuildsit@gmail.com.'],
  ],
};

export const HOME_HI = {
  id: 'home-hi', lang: 'hi', path: '/hi/', short: 'हिंदी', inApp: false, alt: 'home-en', review: true,
  title: 'BizGrow: दुकान का बिल, उधार खाता और स्टॉक, मुफ्त शुरू करें',
  description: 'छोटी दुकानों के लिए BizGrow ऐप: बिल, उधार खाता, स्टॉक और ऑनलाइन स्टोर। मुफ्त प्लान से शुरू करें। कोई विज्ञापन नहीं।',
  h1: 'दुकान का बिल, उधार खाता और स्टॉक, मुफ्त में शुरू करें',
  lede: 'BizGrow छोटी दुकानों और किराना स्टोर के लिए एक आसान ऐप है। कुछ टैप में बिल बनाएँ, देखें कि किस ग्राहक का उधार बाकी है, अपना स्टॉक रखें, और अपनी दुकान का ऑनलाइन लिंक साझा करें। यह फ़ोन के ब्राउज़र में चलता है।',
  sections: [
    { h2: 'BizGrow में क्या है', ul: [
      'बिल: आइटम पर टैप करें, कैश या UPI चुनें, और बिल बन जाएगा। देखें: /hi/billing-app-for-kirana-shop/',
      'उधार खाता: हर ग्राहक का खाता रखें, जो लिया और जो लौटाया, सब एक जगह। देखें: /hi/udhar-khata-app/',
      'स्टॉक: अपने आइटम और स्टॉक की सूची अपडेट रखें। देखें: /stock-inventory-app/',
      'ऑनलाइन स्टोर: अपनी दुकान का लिंक साझा करें, ग्राहक आइटम देखकर ऑर्डर दे सकते हैं। (Growth और All Features प्लान में)',
      'Chotu आवाज़ सहायक: बोलकर बिल में आइटम जोड़ें। Chotu हिंदी, English, मराठी और गुजराती समझता है। देखें: /hi/voice-billing-hindi/',
      'GST ज़रूरी नहीं है: बिना GST के बिल बनाएँ, और जब चाहें तब GST जोड़ें। देखें: /gst-simple-billing/',
    ] },
    { h2: 'मुफ्त शुरुआत', p: [
      'एक मुफ्त प्लान है। पेड प्लान में ज़्यादा बिल, आइटम और लोग, ऑनलाइन स्टोर, उधार की याद दिलाना, रिपोर्ट और आवाज़ सुविधा मिलती है। तुलना के लिए प्लान पेज देखें: /plans/',
    ] },
    { h2: 'आपका डेटा', p: ['BizGrow में कोई विज्ञापन नहीं है। आपकी दुकान का डेटा आपका ही रहता है।'] },
  ],
  faq: [
    ['क्या BizGrow मुफ्त है?', 'हाँ, एक मुफ्त प्लान है जिसमें हर महीने 30 बिल, 50 आइटम और 2 लोग तक की सीमा है। ज़्यादा सुविधाओं के लिए पेड प्लान हैं।'],
    ['क्या इसमें हिंदी है?', 'हाँ। ऐप हिंदी में चलता है, और Chotu हिंदी, English, मराठी और गुजराती बोली समझता है।'],
    ['क्या बिल में GST देना ज़रूरी है?', 'नहीं। बिल GST के बिना बन सकता है। ज़रूरत हो तो GST प्रतिशत और GST नंबर जोड़ सकते हैं।'],
    ['संपर्क कैसे करें?', 'revobuildsit@gmail.com पर लिखें।'],
  ],
};

export const PAGES = [
  {
    id: 'udhar', lang: 'en', path: '/udhar-khata-app/', short: 'Udhar khata', alt: 'udhar-hi',
    title: 'Udhar Khata App for Shops | BizGrow',
    description: 'Udhar khata app for kirana and small shops. Record what each customer owes and pays, see who owes you, and send reminders. Free to start.',
    h1: 'Udhar khata app for your shop',
    lede: 'Udhar khata is the book where you write what a customer took on credit and what they paid back. BizGrow keeps this on your phone in one place, so you can see who owes you money without searching old pages.',
    sections: [
      { h2: 'How it works', p: [
        'Add a customer with their name and phone number. When they take goods on udhar, the bill adds to their balance. When they pay, record the payment and the balance goes down.',
        'Open the khata of any customer to see every bill and payment in order.',
      ] },
      { h2: 'Who owes you', p: [
        'The khata of each customer shows the balance they still owe.',
      ] },
      { h2: 'Payment reminders', p: [
        'On the Growth and All Features plans you can send payment reminders to customers who have udhar pending.',
      ] },
    ],
    faq: [
      ['Can I keep a khata for many customers?', 'Yes. You can keep a khata for each customer you give udhar to.'],
      ['Is my shop data safe?', 'Your shop data stays in your BizGrow account. BizGrow has no ads.'],
      ['Do I need a paid plan for udhar?', 'The khata is part of the app. Payment reminders are on the Growth and All Features plans.'],
    ],
  },
  {
    id: 'billing', lang: 'en', path: '/billing-app-for-kirana-shop/', short: 'Billing', alt: 'billing-hi',
    title: 'Billing App for Kirana Shops | BizGrow',
    description: 'Simple billing app for kirana and small shops. Tap items, choose cash or UPI, and make a bill in a few taps. Free plan to start, no ads.',
    h1: 'Billing app for kirana and small shops',
    lede: 'Make a bill in a few taps. Pick the items, see the total, choose cash or UPI, and save. The bills of each day are kept in one list.',
    sections: [
      { h2: 'Make a bill', p: [
        'Open New sale, tap the items the customer wants, and the total updates on its own.',
        'Choose cash or UPI. If you add your UPI ID to the shop, your invoice shows it.',
      ] },
      { h2: 'Bills and invoices', p: [
        'Open any bill from the day list to see it. Owners can edit or delete a bill.',
        'You can make an invoice as a PDF.',
      ] },
      { h2: 'Limits on each plan', p: [
        'The Free plan includes 30 bills a month, up to 50 items and 2 people. The Growth plan includes 300 bills a month, 500 items and 5 people. The All Features plan has no set limit on these.',
      ] },
    ],
    faq: [
      ['Does it work on a phone?', 'Yes. Open BizGrow in your phone browser, and you can add it to your home screen.'],
      ['Can I bill without GST?', 'Yes. GST is optional on every bill.'],
      ['Is there a free plan?', 'Yes. The Free plan has monthly limits. The plans page compares the plans.'],
    ],
  },
  {
    id: 'stock', lang: 'en', path: '/stock-inventory-app/', short: 'Stock', alt: null,
    title: 'Stock Inventory App for Small Shops | BizGrow',
    description: 'Stock and inventory app for small shops. Keep your item list, prices and stock in one place, and bill from it. Free plan to start.',
    h1: 'Stock inventory app for small shops',
    lede: 'Keep a list of everything you sell, with prices and stock, so you always know what is on the shelf and what to buy next.',
    sections: [
      { h2: 'Your item list', p: [
        'Add each item with its name and price. Billing uses this list, so you tap the item instead of typing it again.',
      ] },
      { h2: 'Stock', p: [
        'You can keep a stock count for each item. The Free plan allows up to 50 items, the Growth plan up to 500 items, and the All Features plan has no set limit.',
      ] },
      { h2: 'Suppliers and reports', p: [
        'On the Growth and All Features plans you can keep a list of your suppliers and see full reports.',
      ] },
    ],
    faq: [
      ['How many items can I add?', 'Free plan: up to 50 items. Growth plan: up to 500. All Features plan: no set limit.'],
      ['Do I type each item again when I bill?', 'No. Pick the items from your item list when you bill.'],
      ['Is stock the same as billing?', 'They work together. Your item list is what billing uses, and the stock list is where you keep it up to date.'],
    ],
  },
  {
    id: 'store', lang: 'en', path: '/online-store-for-shop/', short: 'Online store', alt: null,
    title: 'Online Store for Your Shop | BizGrow',
    description: 'Share a link to your shop online store. Customers see your items and place orders. Included in the Growth and All Features plans.',
    h1: 'Online store for your shop, with a shop link',
    lede: 'Share a link to your shop. Customers open it on their phone, see your items and place an order. You see the orders in BizGrow. The online store is on the Growth and All Features plans, not the Free plan.',
    sections: [
      { h2: 'Share your shop link', p: [
        'Your store has its own link from the app. Share it on WhatsApp, in your shop group, or on your visiting card.',
      ] },
      { h2: 'What customers can do', p: [
        'Customers open your link, see your items, and place an order.',
        'They can check the status of their order with a security check.',
      ] },
      { h2: 'Protection from spam', p: [
        'A security check stops automatic orders. Each visitor has a limit on how many orders and tracking tries they can make in a set time.',
      ] },
    ],
    faq: [
      ['Which plan has the online store?', 'The Growth and All Features plans.'],
      ['Do I need a website of my own?', 'No. The store is part of the app, and you share its link.'],
      ['Will my store show up in Google?', 'No. Store pages are kept out of search results for now.'],
    ],
  },
  {
    id: 'voice', lang: 'en', path: '/voice-billing-hindi/', short: 'Voice billing (Hindi)', alt: 'voice-hi',
    title: 'Voice Billing in Hindi with Chotu | BizGrow',
    description: 'Make bills by speaking in Hindi. Chotu, the voice helper in BizGrow, understands Hindi, English, Marathi and Gujarati. On the All Features plan.',
    h1: 'Voice billing in Hindi with Chotu',
    lede: 'Chotu is the voice helper in BizGrow. Say the item and the quantity, and Chotu adds it to the bill. You check the bill before you save it.',
    sections: [
      { h2: 'How it works', p: [
        'Tap the mic and speak, for example the item name and how many. Chotu fills in the bill. Lines Chotu is unsure of must be checked before you can save.',
      ] },
      { h2: 'Languages', p: [
        'Chotu understands Hindi, English, Marathi and Gujarati.',
      ] },
      { h2: 'It learns your items', p: [
        'Chotu learns the item names you use most in your shop. You can turn this learning off for your shop.',
      ] },
      { h2: 'Plan', p: [
        'Voice is part of the All Features plan. The Free and Growth plans do not include it. Typing always works too.',
      ] },
    ],
    faq: [
      ['Is voice billing free?', 'Voice is part of the All Features plan. The Free and Growth plans do not include it.'],
      ['Does Chotu only work in Hindi?', 'No. It also understands English, Marathi and Gujarati.'],
      ['Can I type instead of speaking?', 'Yes. You can always type the item and quantity.'],
      ['Does Chotu save a bill without my check?', 'No. Lines Chotu is unsure of must be checked before the bill can be saved.'],
    ],
  },
  {
    id: 'gst', lang: 'en', path: '/gst-simple-billing/', short: 'GST optional', alt: null,
    title: 'Simple Billing Without GST | BizGrow',
    description: 'Simple billing for small shops with GST optional. Bill without GST, and add a GST percentage and GST number only when you need a GST invoice.',
    h1: 'Simple billing: GST is optional',
    lede: 'Many small shops do not need GST on every bill. In BizGrow you can bill with no GST, and turn on GST only for the bills that need it.',
    sections: [
      { h2: 'Bill without GST', p: [
        'Choose No GST on the bill, and the total is the total of your items.',
      ] },
      { h2: 'GST when you need it', p: [
        'Pick a GST percentage and add your GST number on the bill. You can then open the invoice as a PDF.',
      ] },
      { h2: 'Check the rules with your accountant', p: [
        'BizGrow helps you bill and keep records. It does not give tax advice and does not file GST returns. Ask your accountant which GST rules apply to your shop.',
      ] },
    ],
    faq: [
      ['Is BizGrow GST-free?', 'BizGrow does not force GST. GST is optional on each bill.'],
      ['Can I make a GST invoice?', 'Yes. Choose a GST percentage and add your GST number, then open the invoice as a PDF.'],
      ['Does BizGrow file GST returns?', 'No. BizGrow does not file GST returns for you.'],
    ],
  },
  {
    id: 'plans', lang: 'en', path: '/plans/', short: 'Plans', alt: null, table: true,
    title: 'BizGrow Plans: Free, Growth and All Features',
    description: 'Compare BizGrow plans: Free, Growth and All Features. See bills, items, people, online store, udhar reminders, voice and reports in each plan.',
    h1: 'BizGrow plans',
    lede: 'Start on the Free plan and move up when your shop needs more. This site does not list prices. For the current price of a plan, write to revobuildsit@gmail.com.',
    sections: [
      { h2: 'What each plan includes', p: ['The table shows what each plan includes. The Plan page in the app is the latest source, if anything here is different.'] },
    ],
    faq: [
      ['Is there a free plan?', 'Yes. The Free plan has 30 bills a month, up to 50 items and 2 people.'],
      ['How do I change my plan?', 'Open Settings, then Plan, and choose the plan you want.'],
      ['Which plan has voice billing?', 'Only the All Features plan includes the Chotu voice helper.'],
    ],
  },
  {
    id: 'about', lang: 'en', path: '/about/', short: 'About and contact', alt: null,
    title: 'About BizGrow and Contact',
    description: 'About BizGrow, a billing, udhar khata and stock app for small Indian shops, and how to contact the team at revobuildsit@gmail.com.',
    h1: 'About BizGrow',
    lede: 'BizGrow is an app for small Indian shops, including kirana stores. It brings billing, udhar khata, stock, an online store and the Chotu voice helper into one app that works in a phone browser.',
    sections: [
      { h2: 'What we believe', ul: [
        'Keep it simple. A shopkeeper should be able to make a bill in a few taps.',
        'Your data stays yours. BizGrow has no ads.',
      ] },
      { h2: 'Contact', p: ['For questions or requests, write to revobuildsit@gmail.com.'] },
    ],
    faq: [
      ['Who runs BizGrow?', 'The team behind this site. Write to revobuildsit@gmail.com.'],
      ['Who is BizGrow for?', 'Small shops in India, such as kirana and general stores, that want billing, udhar and stock in one app.'],
    ],
  },
  {
    id: 'udhar-hi', lang: 'hi', path: '/hi/udhar-khata-app/', short: 'उधार खाता', alt: 'udhar', review: true,
    title: 'उधार खाता ऐप | BizGrow',
    description: 'छोटी दुकानों के लिए उधार खाता ऐप। हर ग्राहक का उधार और भुगतान लिखें, देखें कौन कितना बाकी देता है। मुफ्त शुरू करें।',
    h1: 'दुकान के लिए उधार खाता ऐप',
    lede: 'उधार खाता वह बही है जिसमें लिखा जाता है कि ग्राहक ने उधार क्या लिया और क्या लौटाया। BizGrow इसे आपके फ़ोन में एक जगह रखता है।',
    sections: [
      { h2: 'कैसे काम करता है', p: ['ग्राहक का नाम और फ़ोन नंबर डालें। जब वह उधार लेता है, तो बिल उसके बाकी में जुड़ता है। जब वह पैसे देता है, तो भुगतान दर्ज करें और बाकी कम हो जाएगा।'] },
      { h2: 'कौन कितना देना है', p: ['खाता पेज पर कुल वसूली और कितने ग्राहक बाकी हैं, यह दिखता है।'] },
      { h2: 'भुगतान की याद दिलाना', p: ['Growth और All Features प्लान में बकाया ग्राहकों को भुगतान की याद दिलाने का संदेश भेज सकते हैं।'] },
    ],
    faq: [
      ['क्या कई ग्राहकों का खाता रख सकते हैं?', 'हाँ, जिस ग्राहक को उधार देते हैं, उसका खाता रख सकते हैं।'],
      ['क्या मेरा डेटा सुरक्षित है?', 'आपका डेटा आपके BizGrow खाते में रहता है। इसमें कोई विज्ञापन नहीं है।'],
      ['क्या याद दिलाने के लिए अलग प्लान चाहिए?', 'उधार खाता बुनियादी सुविधा है। भुगतान की याद दिलाने की सुविधा Growth और All Features प्लान में है।'],
    ],
  },
  {
    id: 'billing-hi', lang: 'hi', path: '/hi/billing-app-for-kirana-shop/', short: 'बिलिंग', alt: 'billing', review: true,
    title: 'किराना दुकान के लिए बिलिंग ऐप | BizGrow',
    description: 'किराना और छोटी दुकानों के लिए आसान बिलिंग ऐप। आइटम पर टैप करें, कैश या UPI चुनें, कुछ टैप में बिल बनाएँ। मुफ्त प्लान से शुरू करें।',
    h1: 'किराना और छोटी दुकानों के लिए बिलिंग ऐप',
    lede: 'कुछ टैप में बिल बनाएँ। आइटम चुनें, कुल रकम देखें, कैश या UPI चुनें और सेव करें।',
    sections: [
      { h2: 'बिल बनाना', p: ['नई बिक्री खोलें, ग्राहक के आइटम पर टैप करें। कुल रकम अपने आप बदलती रहती है।', 'कैश या UPI चुनें। दुकान में UPI ID जोड़ें तो इनवॉइस पर वह दिखता है।'] },
      { h2: 'बिल और इनवॉइस', p: ['दिन की बिल सूची से कोई भी बिल खोलकर देखें। मालिक बिल बदल या हटा सकता है।', 'इनवॉइस PDF के रूप में बना सकते हैं।'] },
      { h2: 'हर प्लान की सीमा', p: ['मुफ्त प्लान में हर महीने 30 बिल, 50 आइटम और 2 लोग तक। Growth में 300 बिल, 500 आइटम और 5 लोग। All Features में इन पर कोई तय सीमा नहीं है।'] },
    ],
    faq: [
      ['क्या यह फ़ोन पर चलता है?', 'हाँ। फ़ोन के ब्राउज़र में खोलें और होम स्क्रीन पर जोड़ सकते हैं।'],
      ['क्या बिना GST के बिल बन सकता है?', 'हाँ, हर बिल पर GST ज़रूरी नहीं है।'],
      ['क्या मुफ्त प्लान है?', 'हाँ। प्लान पेज पर सभी प्लान की तुलना देखें।'],
    ],
  },
  {
    id: 'voice-hi', lang: 'hi', path: '/hi/voice-billing-hindi/', short: 'Chotu आवाज़', alt: 'voice', review: true,
    title: 'हिंदी में आवाज़ से बिलिंग | Chotu, BizGrow',
    description: 'हिंदी में बोलकर बिल बनाएँ। BizGrow के आवाज़ सहायक Chotu हिंदी, English, मराठी और गुजराती समझता है। All Features प्लान में उपलब्ध।',
    h1: 'Chotu के साथ हिंदी में आवाज़ से बिलिंग',
    lede: 'Chotu BizGrow का आवाज़ सहायक है। आइटम का नाम और मात्रा बोलें, Chotu उसे बिल में जोड़ता है। सेव करने से पहले आप लाइनें जाँच सकते हैं।',
    sections: [
      { h2: 'कैसे काम करता है', p: ['माइक दबाएँ और बोलें, जैसे आइटम का नाम और कितने। Chotu बिल भरता है। जिन लाइनों के बारे में Chotu को शक है, उन्हें सेव से पहले जाँचना होगा।'] },
      { h2: 'भाषाएँ', p: ['Chotu हिंदी, English, मराठी और गुजराती बोली समझता है।'] },
      { h2: 'आपके आइटम सीखता है', p: ['Chotu आपकी दुकान में सबसे ज़्यादा बोले जाने वाले आइटम के नाम सीखता है। दुकान के लिए यह सीखना बंद भी किया जा सकता है।'] },
      { h2: 'प्लान', p: ['आवाज़ सुविधा All Features प्लान में है। मुफ्त और Growth प्लान में नहीं है। टाइप करना हमेशा चलता है।'] },
    ],
    faq: [
      ['क्या आवाज़ से बिलिंग मुफ्त है?', 'आवाज़ सुविधा All Features प्लान में है। मुफ्त और Growth प्लान में नहीं है।'],
      ['क्या सिर्फ हिंदी चलती है?', 'नहीं, Chotu English, मराठी और गुजराती भी समझता है।'],
      ['क्या बिना बोले टाइप कर सकते हैं?', 'हाँ, आइटम और मात्रा टाइप कर सकते हैं।'],
      ['क्या Chotu मेरी जाँच के बिना बिल सेव करता है?', 'नहीं। जिन लाइनों पर शक है, उन्हें जाँचे बिना बिल सेव नहीं होगा।'],
    ],
  },
];

export const ALL_PAGES = [HOME_EN, ...PAGES.filter(p => p.lang === 'en'), HOME_HI, ...PAGES.filter(p => p.lang === 'hi')];
