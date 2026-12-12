// Public page text. Every claim here is checked against the product code (GST optional on bills, store and
// udhar features). Do not add prices, ratings or numbers that the app does not show.
// Hindi pages are flagged review: true until a native speaker checks them.

export const HOME_EN = {
  id: 'home-en', lang: 'en', path: '/', short: 'Home', inApp: true, alt: 'home-hi',
  title: 'BizGrow: billing, udhar khata and stock app for small shops',
  description: 'Billing, udhar khata, stock and online store app for Indian shops. No ads, your data stays yours.',
  h1: 'Billing, udhar khata and stock for your shop',
  lede: 'BizGrow is an app for small Indian shops and kirana stores. Make a bill in a few taps, keep a record of what customers owe you, keep your stock list, and share a link to your own online store. It works in your phone browser.',
  sections: [
    { h2: 'What BizGrow does', ul: [
      'Billing: tap the items, choose cash or UPI, and make a bill. You can also make an invoice as a PDF. See the billing page: /billing-app-for-kirana-shop/',
      'Udhar khata: keep a khata for each customer, record what they took and what they paid, and see who owes you. See /udhar-khata-app/',
      'Stock: keep your item list and stock up to date. See /stock-inventory-app/',
      'Online store: share your shop link so customers can see your items and place an order. See /online-store-for-shop/',
      'GST is optional: bill without GST, and add GST only when you need it. See /gst-simple-billing/',
    ] },
    { h2: 'Your data', p: [
      'BizGrow has no ads. Your shop data stays yours.',
    ] },
  ],
  faq: [
    ['Does BizGrow work in Hindi?', 'Yes. The app has Hindi.'],
    ['Do I need GST to use it?', 'No. Bills work without GST. You can add a GST percentage and GST number when you need a GST bill.'],
    ['How do I contact BizGrow?', 'Write to revobuildsit@gmail.com.'],
  ],
};

export const HOME_HI = {
  id: 'home-hi', lang: 'hi', path: '/hi/', short: 'हिंदी', inApp: false, alt: 'home-en', review: true,
  title: 'BizGrow: दुकान का बिल, उधार खाता और स्टॉक',
  description: 'छोटी दुकानों के लिए BizGrow ऐप: बिल, उधार खाता, स्टॉक और ऑनलाइन स्टोर। कोई विज्ञापन नहीं।',
  h1: 'दुकान का बिल, उधार खाता और स्टॉक',
  lede: 'BizGrow छोटी दुकानों और किराना स्टोर के लिए एक आसान ऐप है। कुछ टैप में बिल बनाएँ, देखें कि किस ग्राहक का उधार बाकी है, अपना स्टॉक रखें, और अपनी दुकान का ऑनलाइन लिंक साझा करें। यह फ़ोन के ब्राउज़र में चलता है।',
  sections: [
    { h2: 'BizGrow में क्या है', ul: [
      'बिल: आइटम पर टैप करें, कैश या UPI चुनें, और बिल बन जाएगा। देखें: /hi/billing-app-for-kirana-shop/',
      'उधार खाता: हर ग्राहक का खाता रखें, जो लिया और जो लौटाया, सब एक जगह। देखें: /hi/udhar-khata-app/',
      'स्टॉक: अपने आइटम और स्टॉक की सूची अपडेट रखें। देखें: /stock-inventory-app/',
      'ऑनलाइन स्टोर: अपनी दुकान का लिंक साझा करें, ग्राहक आइटम देखकर ऑर्डर दे सकते हैं। देखें: /online-store-for-shop/',
      'GST ज़रूरी नहीं है: बिना GST के बिल बनाएँ, और जब चाहें तब GST जोड़ें। देखें: /gst-simple-billing/',
    ] },
    { h2: 'आपका डेटा', p: ['BizGrow में कोई विज्ञापन नहीं है। आपकी दुकान का डेटा आपका ही रहता है।'] },
  ],
  faq: [
    ['क्या इसमें हिंदी है?', 'हाँ। ऐप हिंदी में चलता है।'],
    ['क्या बिल में GST देना ज़रूरी है?', 'नहीं। बिल GST के बिना बन सकता है। ज़रूरत हो तो GST प्रतिशत और GST नंबर जोड़ सकते हैं।'],
    ['संपर्क कैसे करें?', 'revobuildsit@gmail.com पर लिखें।'],
  ],
};

export const PAGES = [
  {
    id: 'udhar', lang: 'en', path: '/udhar-khata-app/', short: 'Udhar khata', alt: 'udhar-hi',
    title: 'Udhar Khata App for Shops | BizGrow',
    description: 'Udhar khata app for kirana and small shops. Record what each customer owes and pays, and see who owes you.',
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
    ],
    faq: [
      ['Can I keep a khata for many customers?', 'Yes. You can keep a khata for each customer you give udhar to.'],
      ['Is my shop data safe?', 'Your shop data stays in your BizGrow account. BizGrow has no ads.'],
    ],
  },
  {
    id: 'billing', lang: 'en', path: '/billing-app-for-kirana-shop/', short: 'Billing', alt: 'billing-hi',
    title: 'Billing App for Kirana Shops | BizGrow',
    description: 'Simple billing app for kirana and small shops. Tap items, choose cash or UPI, and make a bill in a few taps. No ads.',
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
    ],
    faq: [
      ['Does it work on a phone?', 'Yes. Open BizGrow in your phone browser, and you can add it to your home screen.'],
      ['Can I bill without GST?', 'Yes. GST is optional on every bill.'],
    ],
  },
  {
    id: 'stock', lang: 'en', path: '/stock-inventory-app/', short: 'Stock', alt: null,
    title: 'Stock Inventory App for Small Shops | BizGrow',
    description: 'Stock and inventory app for small shops. Keep your item list, prices and stock in one place, and bill from it.',
    h1: 'Stock inventory app for small shops',
    lede: 'Keep a list of everything you sell, with prices and stock, so you always know what is on the shelf and what to buy next.',
    sections: [
      { h2: 'Your item list', p: [
        'Add each item with its name and price. Billing uses this list, so you tap the item instead of typing it again.',
      ] },
      { h2: 'Stock', p: [
        'You can keep a stock count for each item.',
      ] },
    ],
    faq: [
      ['Do I type each item again when I bill?', 'No. Pick the items from your item list when you bill.'],
      ['Is stock the same as billing?', 'They work together. Your item list is what billing uses, and the stock list is where you keep it up to date.'],
    ],
  },
  {
    id: 'store', lang: 'en', path: '/online-store-for-shop/', short: 'Online store', alt: null,
    title: 'Online Store for Your Shop | BizGrow',
    description: 'Share a link to your shop online store. Customers see your items and place orders.',
    h1: 'Online store for your shop, with a shop link',
    lede: 'Share a link to your shop. Customers open it on their phone, see your items and place an order. You see the orders in BizGrow.',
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
      ['Do I need a website of my own?', 'No. The store is part of the app, and you share its link.'],
      ['Will my store show up in Google?', 'No. Store pages are kept out of search results for now.'],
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
    id: 'about', lang: 'en', path: '/about/', short: 'About and contact', alt: null,
    title: 'About BizGrow and Contact',
    description: 'About BizGrow, a billing, udhar khata and stock app for small Indian shops, and how to contact the team at revobuildsit@gmail.com.',
    h1: 'About BizGrow',
    lede: 'BizGrow is an app for small Indian shops, including kirana stores. It brings billing, udhar khata, stock and an online store into one app that works in a phone browser.',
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
    description: 'छोटी दुकानों के लिए उधार खाता ऐप। हर ग्राहक का उधार और भुगतान लिखें, देखें कौन कितना बाकी देता है।',
    h1: 'दुकान के लिए उधार खाता ऐप',
    lede: 'उधार खाता वह बही है जिसमें लिखा जाता है कि ग्राहक ने उधार क्या लिया और क्या लौटाया। BizGrow इसे आपके फ़ोन में एक जगह रखता है।',
    sections: [
      { h2: 'कैसे काम करता है', p: ['ग्राहक का नाम और फ़ोन नंबर डालें। जब वह उधार लेता है, तो बिल उसके बाकी में जुड़ता है। जब वह पैसे देता है, तो भुगतान दर्ज करें और बाकी कम हो जाएगा।'] },
      { h2: 'कौन कितना देना है', p: ['खाता पेज पर कुल वसूली और कितने ग्राहक बाकी हैं, यह दिखता है।'] },
    ],
    faq: [
      ['क्या कई ग्राहकों का खाता रख सकते हैं?', 'हाँ, जिस ग्राहक को उधार देते हैं, उसका खाता रख सकते हैं।'],
      ['क्या मेरा डेटा सुरक्षित है?', 'आपका डेटा आपके BizGrow खाते में रहता है। इसमें कोई विज्ञापन नहीं है।'],
    ],
  },
  {
    id: 'billing-hi', lang: 'hi', path: '/hi/billing-app-for-kirana-shop/', short: 'बिलिंग', alt: 'billing', review: true,
    title: 'किराना दुकान के लिए बिलिंग ऐप | BizGrow',
    description: 'किराना और छोटी दुकानों के लिए आसान बिलिंग ऐप। आइटम पर टैप करें, कैश या UPI चुनें, कुछ टैप में बिल बनाएँ।',
    h1: 'किराना और छोटी दुकानों के लिए बिलिंग ऐप',
    lede: 'कुछ टैप में बिल बनाएँ। आइटम चुनें, कुल रकम देखें, कैश या UPI चुनें और सेव करें।',
    sections: [
      { h2: 'बिल बनाना', p: ['नई बिक्री खोलें, ग्राहक के आइटम पर टैप करें। कुल रकम अपने आप बदलती रहती है।', 'कैश या UPI चुनें। दुकान में UPI ID जोड़ें तो इनवॉइस पर वह दिखता है।'] },
      { h2: 'बिल और इनवॉइस', p: ['दिन की बिल सूची से कोई भी बिल खोलकर देखें। मालिक बिल बदल या हटा सकता है।', 'इनवॉइस PDF के रूप में बना सकते हैं।'] },
    ],
    faq: [
      ['क्या यह फ़ोन पर चलता है?', 'हाँ। फ़ोन के ब्राउज़र में खोलें और होम स्क्रीन पर जोड़ सकते हैं।'],
      ['क्या बिना GST के बिल बन सकता है?', 'हाँ, हर बिल पर GST ज़रूरी नहीं है।'],
    ],
  },
];

export const ALL_PAGES = [HOME_EN, ...PAGES.filter(p => p.lang === 'en'), HOME_HI, ...PAGES.filter(p => p.lang === 'hi')];
