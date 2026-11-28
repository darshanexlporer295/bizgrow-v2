// Held-out voice check, sixth set, for the key-free Chotu round. 160 phrases written for a DIFFERENT shop from the
// tuning sets and from set 5 (new customer names and new item names). Written and frozen BEFORE any change to the
// parser, the learner or the smart-guess step for this round. Not used for tuning. Do not edit a phrase, a shop
// entry or an expected value to make it pass; if a phrase or expectation is wrong, say so in the report instead.
// Caveat: the phrases were written by the same author as the parser, so this is not a stranger's speech.
// Mix: number words and digits, half and quarter amounts, dozens, grams, packets, litres, Hindi, Marathi, Gujarati,
// Hinglish and English, possessive and plain customer names, udhar, payments, stock lines, no-order lines, and lists.
// Usage: node tests/voice-heldout-6.mjs            (summary by language and category)
//        node tests/voice-heldout-6.mjs --detail   (also prints each miss)
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.join(here, '..');
const DETAIL = process.argv.includes('--detail');

// The shop for this set: six customers and seventeen items, none of the names used in sets 1 to 5.
const SHOP = {
  customers: [
    { id: 301, name: 'Rahul Desai' }, { id: 302, name: 'Meena Patil' }, { id: 303, name: 'Imran Shaikh' },
    { id: 304, name: 'Kavita Joshi' }, { id: 305, name: 'Vikram Rao' }, { id: 306, name: 'Dhruv Parmar' }
  ],
  products: [
    { id: 41, name: 'Moong Dal', price: 110, cost: 98, stock: 40 },
    { id: 42, name: 'Atta', price: 40, cost: 34, stock: 80 },
    { id: 43, name: 'Mustard Oil', price: 160, cost: 145, stock: 40 },
    { id: 44, name: 'Basmati Rice', price: 90, cost: 80, stock: 60 },
    { id: 45, name: 'Milk Packet', price: 28, cost: 25, stock: 60 },
    { id: 46, name: 'Paneer', price: 300, cost: 270, stock: 20 },
    { id: 47, name: 'Curd', price: 30, cost: 24, stock: 30 },
    { id: 48, name: 'Methi Seeds', price: 120, cost: 105, stock: 20 },
    { id: 49, name: 'Bread', price: 35, cost: 28, stock: 40 },
    { id: 50, name: 'Lemon', price: 5, cost: 3, stock: 200 },
    { id: 51, name: 'Onion', price: 30, cost: 22, stock: 100 },
    { id: 52, name: 'Potato', price: 25, cost: 18, stock: 100 },
    { id: 53, name: 'Tomato', price: 20, cost: 14, stock: 100 },
    { id: 54, name: 'Ghee', price: 500, cost: 460, stock: 15 },
    { id: 55, name: 'Sooji', price: 45, cost: 38, stock: 40 },
    { id: 56, name: 'Chana Dal', price: 95, cost: 84, stock: 40 },
    { id: 57, name: 'Eggs', price: 7, cost: 6, stock: 200 }
  ]
};

// Each entry: l = language, k = category, t = what was said, intent = expected meaning,
// lines = [[item id, quantity]], party = expected customer id, method, amount.
const C = [
  // ---- English (en) ----
  { l: 'en', k: 'num', t: 'three kilo atta', intent: 'sale', lines: [[42, 3]] },
  { l: 'en', k: 'unit', t: 'five kg basmati rice', intent: 'sale', lines: [[44, 5]] },
  { l: 'en', k: 'unit', t: 'two litre mustard oil', intent: 'sale', lines: [[43, 2]] },
  { l: 'en', k: 'dozen', t: 'one dozen eggs', intent: 'sale', lines: [[57, 12]] },
  { l: 'en', k: 'num', t: 'half kilo paneer', intent: 'sale', lines: [[46, 0.5]] },
  { l: 'en', k: 'num', t: 'quarter kilo methi', intent: 'sale', lines: [[48, 0.25]] },
  { l: 'en', k: 'unit', t: 'four packets bread', intent: 'sale', lines: [[49, 4]] },
  { l: 'en', k: 'num', t: 'ten lemons', intent: 'sale', lines: [[50, 10]] },
  { l: 'en', k: 'num', t: 'six onions', intent: 'sale', lines: [[51, 6]] },
  { l: 'en', k: 'num', t: 'seven tomato', intent: 'sale', lines: [[53, 7]] },
  { l: 'en', k: 'num', t: 'two kilo potato', intent: 'sale', lines: [[52, 2]] },
  { l: 'en', k: 'num', t: 'one kilo chana dal', intent: 'sale', lines: [[56, 1]] },
  { l: 'en', k: 'unit', t: 'moong dal 750 gram', intent: 'sale', lines: [[41, 0.75]] },
  { l: 'en', k: 'unit', t: 'sooji 500 grams', intent: 'sale', lines: [[55, 0.5]] },
  { l: 'en', k: 'unit', t: 'ghee one kg', intent: 'sale', lines: [[54, 1]] },
  { l: 'en', k: 'num', t: 'two curd', intent: 'sale', lines: [[47, 2]] },
  { l: 'en', k: 'unit', t: 'three packets milk', intent: 'sale', lines: [[45, 3]] },
  { l: 'en', k: 'udhar', t: 'Rahul Desai 3 kilo atta udhar', intent: 'udhar', lines: [[42, 3]], party: 301, method: 'udhar' },
  { l: 'en', k: 'pay', t: 'Meena Patil paid 200 rupees', intent: 'payment', lines: [], party: 302, amount: 200 },
  { l: 'en', k: 'pay', t: 'Imran Shaikh 150 jama', intent: 'payment', lines: [], party: 303, amount: 150 },
  { l: 'en', k: 'udhar', t: 'Kavita Joshi two kg curd udhar', intent: 'udhar', lines: [[47, 2]], party: 304, method: 'udhar' },
  { l: 'en', k: 'party', t: 'Vikram Rao one kilo ghee', intent: 'sale', lines: [[54, 1]], party: 305 },
  { l: 'en', k: 'pay', t: 'Dhruv Parmar 1000 rupees paid', intent: 'payment', lines: [], party: 306, amount: 1000 },
  { l: 'en', k: 'list', t: 'two kilo atta and one litre mustard oil', intent: 'sale', lines: [[42, 2], [43, 1]] },
  { l: 'en', k: 'list', t: 'bread two and eggs six', intent: 'sale', lines: [[49, 2], [57, 6]] },
  { l: 'en', k: 'none', t: 'nothing sold today', intent: 'none', lines: [] },
  { l: 'en', k: 'stock', t: 'add 10 kg sooji to stock', intent: 'stock_in', lines: [[55, 10]] },
  { l: 'en', k: 'stock', t: 'stock received twenty kilo onion', intent: 'stock_in', lines: [[51, 20]] },
  { l: 'en', k: 'none', t: 'what is my total', intent: 'none', lines: [] },
  { l: 'en', k: 'party', t: 'Meena Patil one kilo paneer', intent: 'sale', lines: [[46, 1]], party: 302 },
  { l: 'en', k: 'list', t: 'one tomato two lemon', intent: 'sale', lines: [[53, 1], [50, 2]] },
  { l: 'en', k: 'num', t: 'one hundred grams paneer', intent: 'sale', lines: [[46, 0.1]] },
  { l: 'en', k: 'dozen', t: 'twelve eggs', intent: 'sale', lines: [[57, 12]] },
  { l: 'en', k: 'num', t: 'eleven lemons', intent: 'sale', lines: [[50, 11]] },
  { l: 'en', k: 'num', t: 'three and a half kilo potato', intent: 'sale', lines: [[52, 3.5]] },
  { l: 'en', k: 'udhar', t: 'Dhruv Parmar two kilo atta udhar', intent: 'udhar', lines: [[42, 2]], party: 306, method: 'udhar' },

  // ---- Hindi (hi) ----
  { l: 'hi', k: 'num', t: 'तीन किलो आटा', intent: 'sale', lines: [[42, 3]] },
  { l: 'hi', k: 'unit', t: 'पांच किलो बासमती चावल', intent: 'sale', lines: [[44, 5]] },
  { l: 'hi', k: 'unit', t: 'दो लीटर सरसों तेल', intent: 'sale', lines: [[43, 2]] },
  { l: 'hi', k: 'dozen', t: 'एक दर्जन अंडे', intent: 'sale', lines: [[57, 12]] },
  { l: 'hi', k: 'num', t: 'आधा किलो पनीर', intent: 'sale', lines: [[46, 0.5]] },
  { l: 'hi', k: 'num', t: 'पाव किलो मेथी', intent: 'sale', lines: [[48, 0.25]] },
  { l: 'hi', k: 'unit', t: 'चार पैकेट ब्रेड', intent: 'sale', lines: [[49, 4]] },
  { l: 'hi', k: 'num', t: 'दस नींबू', intent: 'sale', lines: [[50, 10]] },
  { l: 'hi', k: 'num', t: 'छह प्याज', intent: 'sale', lines: [[51, 6]] },
  { l: 'hi', k: 'num', t: 'सात टमाटर', intent: 'sale', lines: [[53, 7]] },
  { l: 'hi', k: 'num', t: 'दो किलो आलू', intent: 'sale', lines: [[52, 2]] },
  { l: 'hi', k: 'num', t: 'एक किलो चना दाल', intent: 'sale', lines: [[56, 1]] },
  { l: 'hi', k: 'unit', t: 'मूंग दाल 750 ग्राम', intent: 'sale', lines: [[41, 0.75]] },
  { l: 'hi', k: 'unit', t: 'सूजी 500 ग्राम', intent: 'sale', lines: [[55, 0.5]] },
  { l: 'hi', k: 'unit', t: 'घी एक किलो', intent: 'sale', lines: [[54, 1]] },
  { l: 'hi', k: 'num', t: 'दही दो', intent: 'sale', lines: [[47, 2]] },
  { l: 'hi', k: 'unit', t: 'तीन पैकेट दूध', intent: 'sale', lines: [[45, 3]] },
  { l: 'hi', k: 'udhar', t: 'राहुल देसाई तीन किलो आटा उधार', intent: 'udhar', lines: [[42, 3]], party: 301, method: 'udhar' },
  { l: 'hi', k: 'pay', t: 'मीना पाटिल ने दो सौ रुपये दिए', intent: 'payment', lines: [], party: 302, amount: 200 },
  { l: 'hi', k: 'pay', t: 'इमरान शेख ने डेढ़ सौ जमा किए', intent: 'payment', lines: [], party: 303, amount: 150 },
  { l: 'hi', k: 'udhar', t: 'कविता जोशी को दो किलो दही उधार', intent: 'udhar', lines: [[47, 2]], party: 304, method: 'udhar' },
  { l: 'hi', k: 'party', t: 'विक्रम राव को एक किलो घी', intent: 'sale', lines: [[54, 1]], party: 305 },
  { l: 'hi', k: 'pay', t: 'ध्रुव परमार ने हज़ार रुपये दिए', intent: 'payment', lines: [], party: 306, amount: 1000 },
  { l: 'hi', k: 'list', t: 'दो किलो आटा और एक लीटर सरसों तेल', intent: 'sale', lines: [[42, 2], [43, 1]] },
  { l: 'hi', k: 'list', t: 'ब्रेड दो और अंडे छह', intent: 'sale', lines: [[49, 2], [57, 6]] },
  { l: 'hi', k: 'none', t: 'आज कुछ नहीं बेचा', intent: 'none', lines: [] },
  { l: 'hi', k: 'stock', t: 'स्टॉक में दस किलो सूजी जोड़ो', intent: 'stock_in', lines: [[55, 10]] },
  { l: 'hi', k: 'stock', t: 'बीस किलो प्याज़ स्टॉक आया', intent: 'stock_in', lines: [[51, 20]] },
  { l: 'hi', k: 'none', t: 'कुल कितना हुआ', intent: 'none', lines: [] },
  { l: 'hi', k: 'party', t: 'मीना को एक किलो पनीर', intent: 'sale', lines: [[46, 1]], party: 302 },
  { l: 'hi', k: 'list', t: 'एक टमाटर दो नींबू', intent: 'sale', lines: [[53, 1], [50, 2]] },
  { l: 'hi', k: 'num', t: 'सौ ग्राम पनीर', intent: 'sale', lines: [[46, 0.1]] },
  { l: 'hi', k: 'dozen', t: 'बारह अंडे', intent: 'sale', lines: [[57, 12]] },
  { l: 'hi', k: 'num', t: 'ग्यारह नींबू', intent: 'sale', lines: [[50, 11]] },
  { l: 'hi', k: 'num', t: 'साढ़े तीन किलो आलू', intent: 'sale', lines: [[52, 3.5]] },
  { l: 'hi', k: 'udhar', t: 'ध्रुव को दो किलो आटा उधार', intent: 'udhar', lines: [[42, 2]], party: 306, method: 'udhar' },

  // ---- Marathi (mr) ----
  { l: 'mr', k: 'num', t: 'तीन किलो आटा', intent: 'sale', lines: [[42, 3]] },
  { l: 'mr', k: 'unit', t: 'पाच किलो बासमती तांदूळ', intent: 'sale', lines: [[44, 5]] },
  { l: 'mr', k: 'unit', t: 'दोन लिटर मोहरीचे तेल', intent: 'sale', lines: [[43, 2]] },
  { l: 'mr', k: 'dozen', t: 'एक डझन अंडी', intent: 'sale', lines: [[57, 12]] },
  { l: 'mr', k: 'num', t: 'अर्धा किलो पनीर', intent: 'sale', lines: [[46, 0.5]] },
  { l: 'mr', k: 'num', t: 'पाव किलो मेथी', intent: 'sale', lines: [[48, 0.25]] },
  { l: 'mr', k: 'unit', t: 'चार पाकिटे ब्रेड', intent: 'sale', lines: [[49, 4]] },
  { l: 'mr', k: 'num', t: 'दहा लिंबू', intent: 'sale', lines: [[50, 10]] },
  { l: 'mr', k: 'num', t: 'सहा कांदे', intent: 'sale', lines: [[51, 6]] },
  { l: 'mr', k: 'num', t: 'सात टोमॅटो', intent: 'sale', lines: [[53, 7]] },
  { l: 'mr', k: 'num', t: 'दोन किलो बटाटे', intent: 'sale', lines: [[52, 2]] },
  { l: 'mr', k: 'num', t: 'एक किलो चणा डाळ', intent: 'sale', lines: [[56, 1]] },
  { l: 'mr', k: 'unit', t: 'मूग डाळ 750 ग्रॅम', intent: 'sale', lines: [[41, 0.75]] },
  { l: 'mr', k: 'unit', t: 'रवा 500 ग्रॅम', intent: 'sale', lines: [[55, 0.5]] },
  { l: 'mr', k: 'unit', t: 'तूप एक किलो', intent: 'sale', lines: [[54, 1]] },
  { l: 'mr', k: 'num', t: 'दही दोन', intent: 'sale', lines: [[47, 2]] },
  { l: 'mr', k: 'unit', t: 'तीन पाकिटे दूध', intent: 'sale', lines: [[45, 3]] },
  { l: 'mr', k: 'udhar', t: 'राहुल देसाई तीन किलो आटा उधार', intent: 'udhar', lines: [[42, 3]], party: 301, method: 'udhar' },
  { l: 'mr', k: 'pay', t: 'मीना पाटील दोनशे रुपये दिले', intent: 'payment', lines: [], party: 302, amount: 200 },
  { l: 'mr', k: 'pay', t: 'इम्रान शेख दीडशे जमा', intent: 'payment', lines: [], party: 303, amount: 150 },
  { l: 'mr', k: 'udhar', t: 'कविता जोशी दोन किलो दही उधार', intent: 'udhar', lines: [[47, 2]], party: 304, method: 'udhar' },
  { l: 'mr', k: 'party', t: 'विक्रम रावांना एक किलो तूप', intent: 'sale', lines: [[54, 1]], party: 305 },
  { l: 'mr', k: 'pay', t: 'ध्रुव परमारने हजार रुपये दिले', intent: 'payment', lines: [], party: 306, amount: 1000 },
  { l: 'mr', k: 'list', t: 'दोन किलो आटा आणि एक लिटर मोहरी तेल', intent: 'sale', lines: [[42, 2], [43, 1]] },
  { l: 'mr', k: 'list', t: 'ब्रेड दोन आणि अंडी सहा', intent: 'sale', lines: [[49, 2], [57, 6]] },
  { l: 'mr', k: 'none', t: 'आज काहीच विकले नाही', intent: 'none', lines: [] },
  { l: 'mr', k: 'stock', t: 'स्टॉकमध्ये दहा किलो रवा जोडा', intent: 'stock_in', lines: [[55, 10]] },
  { l: 'mr', k: 'stock', t: 'वीस किलो कांदे स्टॉक आला', intent: 'stock_in', lines: [[51, 20]] },
  { l: 'mr', k: 'none', t: 'एकूण किती झाले', intent: 'none', lines: [] },
  { l: 'mr', k: 'party', t: 'मीनाला एक किलो पनीर', intent: 'sale', lines: [[46, 1]], party: 302 },
  { l: 'mr', k: 'list', t: 'एक टोमॅटो दोन लिंबू', intent: 'sale', lines: [[53, 1], [50, 2]] },
  { l: 'mr', k: 'num', t: 'शंभर ग्रॅम पनीर', intent: 'sale', lines: [[46, 0.1]] },
  { l: 'mr', k: 'dozen', t: 'बारा अंडी', intent: 'sale', lines: [[57, 12]] },
  { l: 'mr', k: 'num', t: 'अकरा लिंबू', intent: 'sale', lines: [[50, 11]] },
  { l: 'mr', k: 'num', t: 'साडेतीन किलो बटाटे', intent: 'sale', lines: [[52, 3.5]] },
  { l: 'mr', k: 'udhar', t: 'ध्रुव परमारला दोन किलो आटा उधार', intent: 'udhar', lines: [[42, 2]], party: 306, method: 'udhar' },

  // ---- Gujarati (gu) ----
  { l: 'gu', k: 'num', t: 'ત્રણ કિલો લોટ', intent: 'sale', lines: [[42, 3]] },
  { l: 'gu', k: 'unit', t: 'પાંચ કિલો બાસમતી ચોખા', intent: 'sale', lines: [[44, 5]] },
  { l: 'gu', k: 'unit', t: 'બે લિટર સરસવનું તેલ', intent: 'sale', lines: [[43, 2]] },
  { l: 'gu', k: 'dozen', t: 'એક ડઝન ઈંડા', intent: 'sale', lines: [[57, 12]] },
  { l: 'gu', k: 'num', t: 'અડધો કિલો પનીર', intent: 'sale', lines: [[46, 0.5]] },
  { l: 'gu', k: 'num', t: 'પા કિલો મેથી', intent: 'sale', lines: [[48, 0.25]] },
  { l: 'gu', k: 'unit', t: 'ચાર પેકેટ બ્રેડ', intent: 'sale', lines: [[49, 4]] },
  { l: 'gu', k: 'num', t: 'દસ લીંબુ', intent: 'sale', lines: [[50, 10]] },
  { l: 'gu', k: 'num', t: 'છ ડુંગળી', intent: 'sale', lines: [[51, 6]] },
  { l: 'gu', k: 'num', t: 'સાત ટામેટા', intent: 'sale', lines: [[53, 7]] },
  { l: 'gu', k: 'num', t: 'બે કિલો બટાકા', intent: 'sale', lines: [[52, 2]] },
  { l: 'gu', k: 'num', t: 'એક કિલો ચણા દાળ', intent: 'sale', lines: [[56, 1]] },
  { l: 'gu', k: 'unit', t: 'મગ દાળ 750 ગ્રામ', intent: 'sale', lines: [[41, 0.75]] },
  { l: 'gu', k: 'unit', t: 'રવો 500 ગ્રામ', intent: 'sale', lines: [[55, 0.5]] },
  { l: 'gu', k: 'unit', t: 'ઘી એક કિલો', intent: 'sale', lines: [[54, 1]] },
  { l: 'gu', k: 'num', t: 'દહીં બે', intent: 'sale', lines: [[47, 2]] },
  { l: 'gu', k: 'udhar', t: 'રાહુલ દેસાઈ ના નામે ત્રણ કિલો લોટ ઉધાર', intent: 'udhar', lines: [[42, 3]], party: 301, method: 'udhar' },
  { l: 'gu', k: 'pay', t: 'મીના પાટીલ ને બસો રૂપિયા આપ્યા', intent: 'payment', lines: [], party: 302, amount: 200 },
  { l: 'gu', k: 'pay', t: 'ઈમરાન શેખ દોઢસો જમા', intent: 'payment', lines: [], party: 303, amount: 150 },
  { l: 'gu', k: 'udhar', t: 'કવિતા જોશી ને બે કિલો દહીં ઉધાર', intent: 'udhar', lines: [[47, 2]], party: 304, method: 'udhar' },
  { l: 'gu', k: 'party', t: 'વિક્રમ રાવ ને એક કિલો ઘી', intent: 'sale', lines: [[54, 1]], party: 305 },
  { l: 'gu', k: 'pay', t: 'ધ્રુવ પરમાર એ હજાર રૂપિયા આપ્યા', intent: 'payment', lines: [], party: 306, amount: 1000 },
  { l: 'gu', k: 'list', t: 'બે કિલો લોટ અને એક લિટર સરસવ તેલ', intent: 'sale', lines: [[42, 2], [43, 1]] },
  { l: 'gu', k: 'list', t: 'બ્રેડ બે અને ઈંડા છ', intent: 'sale', lines: [[49, 2], [57, 6]] },
  { l: 'gu', k: 'none', t: 'આજે કંઈ વેચ્યું નથી', intent: 'none', lines: [] },

  // ---- Hinglish (hg) ----
  { l: 'hg', k: 'num', t: 'teen kilo atta', intent: 'sale', lines: [[42, 3]] },
  { l: 'hg', k: 'unit', t: 'paanch kilo basmati chawal', intent: 'sale', lines: [[44, 5]] },
  { l: 'hg', k: 'unit', t: 'do litre mustard oil', intent: 'sale', lines: [[43, 2]] },
  { l: 'hg', k: 'dozen', t: 'ek darjan ande', intent: 'sale', lines: [[57, 12]] },
  { l: 'hg', k: 'num', t: 'aadha kilo paneer', intent: 'sale', lines: [[46, 0.5]] },
  { l: 'hg', k: 'num', t: 'paav kilo methi', intent: 'sale', lines: [[48, 0.25]] },
  { l: 'hg', k: 'unit', t: 'chaar packet bread', intent: 'sale', lines: [[49, 4]] },
  { l: 'hg', k: 'num', t: 'das nimbu', intent: 'sale', lines: [[50, 10]] },
  { l: 'hg', k: 'num', t: 'chhe pyaaz', intent: 'sale', lines: [[51, 6]] },
  { l: 'hg', k: 'num', t: 'saat tamatar', intent: 'sale', lines: [[53, 7]] },
  { l: 'hg', k: 'num', t: 'do kilo aloo', intent: 'sale', lines: [[52, 2]] },
  { l: 'hg', k: 'num', t: 'ek kilo chana dal', intent: 'sale', lines: [[56, 1]] },
  { l: 'hg', k: 'unit', t: 'moong daal 750 gram', intent: 'sale', lines: [[41, 0.75]] },
  { l: 'hg', k: 'unit', t: 'sooji 500 gram', intent: 'sale', lines: [[55, 0.5]] },
  { l: 'hg', k: 'unit', t: 'ghee ek kilo', intent: 'sale', lines: [[54, 1]] },
  { l: 'hg', k: 'num', t: 'dahi do', intent: 'sale', lines: [[47, 2]] },
  { l: 'hg', k: 'udhar', t: 'Rahul Desai ko teen kilo atta udhar', intent: 'udhar', lines: [[42, 3]], party: 301, method: 'udhar' },
  { l: 'hg', k: 'pay', t: 'Meena Patil ne do sau rupees diye', intent: 'payment', lines: [], party: 302, amount: 200 },
  { l: 'hg', k: 'pay', t: 'Imran Shaikh ne dedh sau jama kiye', intent: 'payment', lines: [], party: 303, amount: 150 },
  { l: 'hg', k: 'udhar', t: 'Kavita Joshi ko do kilo dahi udhar', intent: 'udhar', lines: [[47, 2]], party: 304, method: 'udhar' },
  { l: 'hg', k: 'party', t: 'Vikram Rao ko ek kilo ghee', intent: 'sale', lines: [[54, 1]], party: 305 },
  { l: 'hg', k: 'pay', t: 'Dhruv Parmar ne hazaar diye', intent: 'payment', lines: [], party: 306, amount: 1000 },
  { l: 'hg', k: 'list', t: 'do kilo atta aur ek litre mustard oil', intent: 'sale', lines: [[42, 2], [43, 1]] },
  { l: 'hg', k: 'list', t: 'bread do aur ande chhe', intent: 'sale', lines: [[49, 2], [57, 6]] },
  { l: 'hg', k: 'none', t: 'aaj kuch nahi becha', intent: 'none', lines: [] },
  { l: 'hg', k: 'stock', t: 'stock mein das kilo sooji add karo', intent: 'stock_in', lines: [[55, 10]] },
  { l: 'hg', k: 'stock', t: 'bees kilo pyaaz stock aaya', intent: 'stock_in', lines: [[51, 20]] },
  { l: 'hg', k: 'party', t: 'Meena ko ek kilo paneer', intent: 'sale', lines: [[46, 1]], party: 302 },
  { l: 'hg', k: 'list', t: 'ek tamatar do nimbu', intent: 'sale', lines: [[53, 1], [50, 2]] },
  { l: 'hg', k: 'num', t: 'sau gram paneer', intent: 'sale', lines: [[46, 0.1]] }
];

function loadParser(file) {
  const sandbox = { window: {} };
  sandbox.window.BGV2 = { S: JSON.parse(JSON.stringify(SHOP)) };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox);
  return sandbox.window.BGV2.parse;
}

function judge(c, parse) {
  const p = parse(c.t);
  const miss = [];
  const want = c.lines.map(([id, q]) => id + ':' + q).sort().join(' ');
  const got = p.lines.map(l => l.product_id + ':' + l.qty).sort().join(' ');
  if (want !== got) miss.push('items');
  if (p.intent !== c.intent) miss.push('meaning');
  if (c.party !== undefined) {
    const one = p.party && p.party.status === 'one' ? p.party.customer.id : 0;
    if (one !== c.party) miss.push('customer');
  }
  if (c.method !== undefined && p.method !== c.method) miss.push('method');
  if (c.amount !== undefined && p.amount !== c.amount) miss.push('amount');
  return { ok: miss.length === 0, miss, p };
}

const parser = path.join(repo, 'v2', 'assets', 'v2-parse.js');
const parse = loadParser(parser);
const fails = [];
const byLang = {}, byCat = {};
for (const c of C) {
  const r = judge(c, parse);
  for (const [tbl, key] of [[byLang, c.l], [byCat, c.k]]) {
    const t = tbl[key] || (tbl[key] = { n: 0, ok: 0 });
    t.n++; if (r.ok) t.ok++;
  }
  if (!r.ok) fails.push({ c, miss: r.miss, p: r.p });
}
const pct = (x, n) => Math.round((x / n) * 100) + '%';
console.log('== voice held-out set 6: ' + C.length + ' phrases, different shop, not used for tuning');
console.log('by language: ' + Object.keys(byLang).map(l => l + ' ' + byLang[l].ok + '/' + byLang[l].n).join(', '));
console.log('by kind: ' + Object.keys(byCat).map(k => k + ' ' + byCat[k].ok + '/' + byCat[k].n).join(', '));
if (DETAIL) for (const f of fails) console.log('  MISS [' + f.c.l + '] ' + f.c.t + ' -> ' + f.miss.join(', '));
console.log('== voice-heldout-6: PASS=' + (C.length - fails.length) + ' FAIL=' + fails.length + ' (' + pct(C.length - fails.length, C.length) + ')');
process.exit(0);
