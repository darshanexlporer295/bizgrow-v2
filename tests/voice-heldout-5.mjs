// Held-out voice check, fifth set, for the key-free Chotu round. 168 phrases written for a DIFFERENT shop from the
// tuning sets (new item names and new customer names), so the parser has to match against this shop's own names.
// Written and frozen before any change to the parser for this round. Not used for tuning. Do not edit a phrase or an
// expected value to make it pass; if the phrase or the expectation is wrong, say so in the report instead.
// Mix: number words and digits, half and quarter amounts, dozens, grams, packets and pudi, Hindi, Marathi, Gujarati,
// Hinglish and English, possessive customer names, udhar, payments, stock lines, no-order lines, out-of-shop items,
// and speech-recognition style mis-hearings.
// Usage: node tests/voice-heldout-5.mjs            (summary by language and category)
//        node tests/voice-heldout-5.mjs --detail   (also prints each miss)
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.join(here, '..');
const DETAIL = process.argv.includes('--detail');

// The shop for this set: five customers and fifteen items, all with names the tuning sets never used.
const SHOP = {
  customers: [
    { id: 201, name: 'Anil Kumar' }, { id: 202, name: 'Pooja Sharma' }, { id: 203, name: 'Farida Begum' },
    { id: 204, name: 'Suresh Chavan' }, { id: 205, name: 'Lata Mehta' }
  ],
  products: [
    { id: 21, name: 'Besan', price: 80, cost: 70, stock: 40 },
    { id: 22, name: 'Toor Dal', price: 120, cost: 105, stock: 40 },
    { id: 23, name: 'Poha', price: 45, cost: 38, stock: 40 },
    { id: 24, name: 'Maggi Noodles', price: 14, cost: 11, stock: 40 },
    { id: 25, name: 'Parle-G Biscuits', price: 10, cost: 8, stock: 40 },
    { id: 26, name: 'Coconut Oil', price: 210, cost: 190, stock: 40 },
    { id: 27, name: 'Jeera', price: 280, cost: 250, stock: 40 },
    { id: 28, name: 'Rava', price: 50, cost: 42, stock: 40 },
    { id: 29, name: 'Jaggery', price: 60, cost: 50, stock: 40 },
    { id: 30, name: 'Sabudana', price: 90, cost: 78, stock: 40 },
    { id: 31, name: 'Turmeric', price: 40, cost: 33, stock: 40 },
    { id: 32, name: 'Dettol Soap', price: 45, cost: 38, stock: 40 },
    { id: 33, name: 'Butter', price: 55, cost: 48, stock: 40 },
    { id: 34, name: 'Eggs', price: 7, cost: 6, stock: 200 },
    { id: 35, name: 'Haldi Powder Pack', price: 25, cost: 20, stock: 40 }
  ]
};

// Each entry: l = language, k = category, t = what was said, intent = expected meaning,
// lines = [[item id, quantity]], party = expected customer id (0 = no single customer), method, amount.
const C = [
  // ---- English and mixed English (en) ----
  { l: 'en', k: 'num', t: 'two kilo besan', intent: 'sale', lines: [[21, 2]] },
  { l: 'en', k: 'num', t: 'one kg toor dal', intent: 'sale', lines: [[22, 1]] },
  { l: 'en', k: 'unit', t: 'three packets maggi', intent: 'sale', lines: [[24, 3]] },
  { l: 'en', k: 'num', t: 'half kilo jaggery', intent: 'sale', lines: [[29, 0.5]] },
  { l: 'en', k: 'num', t: 'quarter kilo jeera', intent: 'sale', lines: [[27, 0.25]] },
  { l: 'en', k: 'udhar', t: 'Anil Kumar 2 kg poha udhar', intent: 'udhar', lines: [[23, 2]], party: 201, method: 'udhar' },
  { l: 'en', k: 'pay', t: 'Pooja paid 500 rupees', intent: 'payment', lines: [], party: 202, amount: 500 },
  { l: 'en', k: 'pay', t: 'Suresh Chavan 300 jama', intent: 'payment', lines: [], party: 204, amount: 300 },
  { l: 'en', k: 'num', t: 'seven eggs', intent: 'sale', lines: [[34, 7]] },
  { l: 'en', k: 'dozen', t: 'one dozen eggs', intent: 'sale', lines: [[34, 12]] },
  { l: 'en', k: 'dozen', t: 'two dozen eggs', intent: 'sale', lines: [[34, 24]] },
  { l: 'en', k: 'unit', t: 'butter one packet', intent: 'sale', lines: [[33, 1]] },
  { l: 'en', k: 'num', t: 'rava 5 kilo', intent: 'sale', lines: [[28, 5]] },
  { l: 'en', k: 'num', t: 'sabudana one and a half kilo', intent: 'sale', lines: [[30, 1.5]] },
  { l: 'en', k: 'unit', t: 'turmeric 250 gram', intent: 'sale', lines: [[31, 0.25]] },
  { l: 'en', k: 'udhar', t: 'Farida Begum two kg rava on credit', intent: 'udhar', lines: [[28, 2]], party: 203, method: 'udhar' },
  { l: 'en', k: 'udhar', t: 'Lata Mehta one jaggery credit', intent: 'udhar', lines: [[29, 1]], party: 205, method: 'udhar' },
  { l: 'en', k: 'list', t: 'bill for Anil, two toor dal and one poha', intent: 'sale', lines: [[22, 2], [23, 1]], party: 201 },
  { l: 'en', k: 'num', t: 'dettol soap three', intent: 'sale', lines: [[32, 3]] },
  { l: 'en', k: 'unit', t: 'coconut oil 2 litre', intent: 'sale', lines: [[26, 2]] },
  { l: 'en', k: 'num', t: 'eggs 6', intent: 'sale', lines: [[34, 6]] },
  { l: 'en', k: 'stock', t: 'stock add 20 kg besan', intent: 'stock_in', lines: [[21, 20]] },
  { l: 'en', k: 'stock', t: 'add 15 kg rava in stock', intent: 'stock_in', lines: [[28, 15]] },
  { l: 'en', k: 'none', t: 'no sale today', intent: 'none', lines: [] },
  { l: 'en', k: 'party', t: 'Suresh Chavan three kilo besan', intent: 'sale', lines: [[21, 3]], party: 204 },
  { l: 'en', k: 'pay', t: 'Anil Kumar paid five hundred', intent: 'payment', lines: [], party: 201, amount: 500 },
  { l: 'en', k: 'udhar', t: 'Pooja three packets maggi udhar', intent: 'udhar', lines: [[24, 3]], party: 202, method: 'udhar' },
  { l: 'en', k: 'list', t: 'besan two kilo and rava one kilo', intent: 'sale', lines: [[21, 2], [28, 1]] },
  { l: 'en', k: 'num', t: 'eleven eggs', intent: 'sale', lines: [[34, 11]] },
  { l: 'en', k: 'amount', t: 'fifty rupees besan udhar Pooja', intent: 'udhar', lines: [[21, 1]], party: 202, method: 'udhar', amount: 50 },
  { l: 'en', k: 'unit', t: 'coconut oil 1 litre', intent: 'sale', lines: [[26, 1]] },
  { l: 'en', k: 'num', t: 'dal two kg', intent: 'sale', lines: [[22, 2]] },
  { l: 'en', k: 'neg', t: 'chai two cups', intent: 'none', lines: [] },
  { l: 'en', k: 'neg', t: 'sugar five kilo', intent: 'none', lines: [] },
  { l: 'en', k: 'udhar', t: 'Ramesh two kilo besan udhar', intent: 'udhar', lines: [[21, 2]], party: 0, method: 'udhar' },
  { l: 'en', k: 'asr', t: 'tur dal two kilo', intent: 'sale', lines: [[22, 2]] },
  { l: 'en', k: 'asr', t: 'bessan teen kilo', intent: 'sale', lines: [[21, 3]] },
  { l: 'en', k: 'asr', t: 'maggie do packet', intent: 'sale', lines: [[24, 2]] },
  { l: 'en', k: 'asr', t: 'parley g teen packet', intent: 'sale', lines: [[25, 3]] },
  { l: 'en', k: 'asr', t: 'saboodana ek kilo', intent: 'sale', lines: [[30, 1]] },
  { l: 'en', k: 'asr', t: 'jeera do kilo', intent: 'sale', lines: [[27, 2]] },
  { l: 'en', k: 'asr', t: 'lata metha ko ek kilo jaggery udhar', intent: 'udhar', lines: [[29, 1]], party: 205, method: 'udhar' },
  { l: 'en', k: 'list', t: 'one kilo besan and two packets maggi', intent: 'sale', lines: [[21, 1], [24, 2]] },
  { l: 'en', k: 'list', t: 'Anil Kumar: 2 toor dal, 1 poha', intent: 'sale', lines: [[22, 2], [23, 1]], party: 201 },
  { l: 'en', k: 'asr', t: 'poha teen packet anil', intent: 'sale', lines: [[23, 3]], party: 201 },
  { l: 'en', k: 'none', t: 'what is the total for today', intent: 'none', lines: [] },
  { l: 'en', k: 'twelve', t: 'twelve eggs', intent: 'sale', lines: [[34, 12]] },

  // ---- Hindi (hi) ----
  { l: 'hi', k: 'num', t: 'दो किलो बेसन', intent: 'sale', lines: [[21, 2]] },
  { l: 'hi', k: 'num', t: 'एक किलो तुअर दाल', intent: 'sale', lines: [[22, 1]] },
  { l: 'hi', k: 'unit', t: 'तीन पैकेट मैगी', intent: 'sale', lines: [[24, 3]] },
  { l: 'hi', k: 'num', t: 'आधा किलो गुड़', intent: 'sale', lines: [[29, 0.5]] },
  { l: 'hi', k: 'num', t: 'पाव किलो जीरा', intent: 'sale', lines: [[27, 0.25]] },
  { l: 'hi', k: 'udhar', t: 'अनिल कुमार को दो किलो पोहा उधार', intent: 'udhar', lines: [[23, 2]], party: 201, method: 'udhar' },
  { l: 'hi', k: 'pay', t: 'पूजा शर्मा ने पांच सौ रुपये दिए', intent: 'payment', lines: [], party: 202, amount: 500 },
  { l: 'hi', k: 'pay', t: 'सुरेश चव्हाण ने 300 जमा किए', intent: 'payment', lines: [], party: 204, amount: 300 },
  { l: 'hi', k: 'num', t: 'सात अंडे', intent: 'sale', lines: [[34, 7]] },
  { l: 'hi', k: 'dozen', t: 'दो दर्जन अंडे', intent: 'sale', lines: [[34, 24]] },
  { l: 'hi', k: 'dozen', t: 'एक दर्जन अंडे', intent: 'sale', lines: [[34, 12]] },
  { l: 'hi', k: 'unit', t: 'मक्खन एक पैकेट', intent: 'sale', lines: [[33, 1]] },
  { l: 'hi', k: 'num', t: 'रवा पांच किलो', intent: 'sale', lines: [[28, 5]] },
  { l: 'hi', k: 'num', t: 'साबूदाना डेढ़ किलो', intent: 'sale', lines: [[30, 1.5]] },
  { l: 'hi', k: 'unit', t: '250 ग्राम हल्दी', intent: 'sale', lines: [[31, 0.25]] },
  { l: 'hi', k: 'udhar', t: 'फरीदा बेगम को दो किलो रवा उधार', intent: 'udhar', lines: [[28, 2]], party: 203, method: 'udhar' },
  { l: 'hi', k: 'udhar', t: 'लता मेहता को एक गुड़ उधार', intent: 'udhar', lines: [[29, 1]], party: 205, method: 'udhar' },
  { l: 'hi', k: 'list', t: 'अनिल को दो तुअर दाल और एक पोहा', intent: 'sale', lines: [[22, 2], [23, 1]], party: 201 },
  { l: 'hi', k: 'num', t: 'डेटॉल साबुन तीन', intent: 'sale', lines: [[32, 3]] },
  { l: 'hi', k: 'unit', t: 'नारियल तेल दो लीटर', intent: 'sale', lines: [[26, 2]] },
  { l: 'hi', k: 'stock', t: 'स्टॉक में बीस किलो बेसन जोड़ो', intent: 'stock_in', lines: [[21, 20]] },
  { l: 'hi', k: 'stock', t: 'माल आया डेढ़ किलो जीरा', intent: 'stock_in', lines: [[27, 1.5]] },
  { l: 'hi', k: 'none', t: 'आज कुछ नहीं बेचा', intent: 'none', lines: [] },
  { l: 'hi', k: 'party', t: 'सुरेश को तीन किलो बेसन', intent: 'sale', lines: [[21, 3]], party: 204 },
  { l: 'hi', k: 'udhar', t: 'पूजा को तीन पैकेट मैगी उधार', intent: 'udhar', lines: [[24, 3]], party: 202, method: 'udhar' },
  { l: 'hi', k: 'unit', t: 'पारले जी दस पैकेट', intent: 'sale', lines: [[25, 10]] },
  { l: 'hi', k: 'udhar', t: 'पार्ले जी दो पैकेट उधार अनिल', intent: 'udhar', lines: [[25, 2]], party: 201, method: 'udhar' },
  { l: 'hi', k: 'list', t: 'बेसन दो किलो, रवा एक किलो', intent: 'sale', lines: [[21, 2], [28, 1]] },
  { l: 'hi', k: 'list', t: 'पांच अंडे और दो मक्खन', intent: 'sale', lines: [[34, 5], [33, 2]] },
  { l: 'hi', k: 'pay', t: 'लता मेहता ने दो सौ रुपये जमा किए', intent: 'payment', lines: [], party: 205, amount: 200 },
  { l: 'hi', k: 'neg', t: 'चाय दो कप', intent: 'none', lines: [] },
  { l: 'hi', k: 'asr', t: 'बेसन तीन किलो', intent: 'sale', lines: [[21, 3]] },
  { l: 'hi', k: 'asr', t: 'मैगी दो पैकेट', intent: 'sale', lines: [[24, 2]] },
  { l: 'hi', k: 'asr', t: 'अनिल कुमार को एक पोहा उधार', intent: 'udhar', lines: [[23, 1]], party: 201, method: 'udhar' },
  { l: 'hi', k: 'asr', t: 'फरीदा बेगम को दो किलो रवा उधार लिखो', intent: 'udhar', lines: [[28, 2]], party: 203, method: 'udhar' },
  { l: 'hi', k: 'none', t: 'ये बिल सेव करो', intent: 'none', lines: [] },
  { l: 'hi', k: 'stock', t: 'तीस किलो जीरा स्टॉक में डालो', intent: 'stock_in', lines: [[27, 30]] },

  // ---- Marathi (mr) ----
  { l: 'mr', k: 'num', t: 'दोन किलो बेसन', intent: 'sale', lines: [[21, 2]] },
  { l: 'mr', k: 'num', t: 'एक किलो तूर डाळ', intent: 'sale', lines: [[22, 1]] },
  { l: 'mr', k: 'unit', t: 'तीन पुडे पोहे', intent: 'sale', lines: [[23, 3]] },
  { l: 'mr', k: 'unit', t: 'मॅगी चार पुडे', intent: 'sale', lines: [[24, 4]] },
  { l: 'mr', k: 'unit', t: 'पार्ले जी दोन पुडे', intent: 'sale', lines: [[25, 2]] },
  { l: 'mr', k: 'num', t: 'रवा पाच किलो', intent: 'sale', lines: [[28, 5]] },
  { l: 'mr', k: 'num', t: 'गूळ अर्धा किलो', intent: 'sale', lines: [[29, 0.5]] },
  { l: 'mr', k: 'num', t: 'साबुदाणा दीड किलो', intent: 'sale', lines: [[30, 1.5]] },
  { l: 'mr', k: 'num', t: 'हळद पाव किलो', intent: 'sale', lines: [[31, 0.25]] },
  { l: 'mr', k: 'udhar', t: 'अनिल कुमार ला दोन किलो पोहे उधार', intent: 'udhar', lines: [[23, 2]], party: 201, method: 'udhar' },
  { l: 'mr', k: 'pay', t: 'पूजा शर्मा ने पाचशे रुपये दिले', intent: 'payment', lines: [], party: 202, amount: 500 },
  { l: 'mr', k: 'pay', t: 'सुरेश चव्हाणकडून तीनशे रुपये जमा झाले', intent: 'payment', lines: [], party: 204, amount: 300 },
  { l: 'mr', k: 'num', t: 'सहा अंडी', intent: 'sale', lines: [[34, 6]] },
  { l: 'mr', k: 'dozen', t: 'एक डझन अंडी', intent: 'sale', lines: [[34, 12]] },
  { l: 'mr', k: 'dozen', t: 'दोन डझन अंडी', intent: 'sale', lines: [[34, 24]] },
  { l: 'mr', k: 'unit', t: 'बटर एक पुडा', intent: 'sale', lines: [[33, 1]] },
  { l: 'mr', k: 'each', t: 'बेसन, रवा प्रत्येकी दोन किलो', intent: 'sale', lines: [[21, 2], [28, 2]] },
  { l: 'mr', k: 'udhar', t: 'तूर डाळ तीन किलो लता मेहता उधार', intent: 'udhar', lines: [[22, 3]], party: 205, method: 'udhar' },
  { l: 'mr', k: 'udhar', t: 'अनिल ची उधारी दोन पुडे मॅगी', intent: 'udhar', lines: [[24, 2]], party: 201, method: 'udhar' },
  { l: 'mr', k: 'udhar', t: 'फरीदा बेगमचे रवा दोन किलो उधार', intent: 'udhar', lines: [[28, 2]], party: 203, method: 'udhar' },
  { l: 'mr', k: 'pay', t: 'सुरेश ने दोनशे रुपये दिले', intent: 'payment', lines: [], party: 204, amount: 200 },
  { l: 'mr', k: 'stock', t: 'रवा सहा किलो स्टॉकमध्ये टाका', intent: 'stock_in', lines: [[28, 6]] },
  { l: 'mr', k: 'unit', t: 'दोन लीटर खोबरेल तेल', intent: 'sale', lines: [[26, 2]] },
  { l: 'mr', k: 'unit', t: 'डेटॉल साबण तीन', intent: 'sale', lines: [[32, 3]] },
  { l: 'mr', k: 'num', t: 'लोणी दोन पुडे', intent: 'sale', lines: [[33, 2]] },
  { l: 'mr', k: 'none', t: 'आज कोणी आले नाही', intent: 'none', lines: [] },
  { l: 'mr', k: 'none', t: 'कोणतेही बिल नाही', intent: 'none', lines: [] },
  { l: 'mr', k: 'party', t: 'सुरेश ला तीन किलो बेसन', intent: 'sale', lines: [[21, 3]], party: 204 },
  { l: 'mr', k: 'asr', t: 'बेसन तीन किलो', intent: 'sale', lines: [[21, 3]] },
  { l: 'mr', k: 'asr', t: 'मॅगी दोन पुडे', intent: 'sale', lines: [[24, 2]] },
  { l: 'mr', k: 'list', t: 'एक किलो बेसन आणि दोन पुडे मॅगी', intent: 'sale', lines: [[21, 1], [24, 2]] },
  { l: 'mr', k: 'list', t: 'अनिल कुमार: दोन तूर डाळ, एक पोहे', intent: 'sale', lines: [[22, 2], [23, 1]], party: 201 },
  { l: 'mr', k: 'neg', t: 'साखर पाच किलो', intent: 'none', lines: [] },

  // ---- Gujarati (gu) ----
  { l: 'gu', k: 'num', t: 'બે કિલો બેસન', intent: 'sale', lines: [[21, 2]] },
  { l: 'gu', k: 'num', t: 'એક કિલો તુવેર દાળ', intent: 'sale', lines: [[22, 1]] },
  { l: 'gu', k: 'unit', t: 'ત્રણ પેકેટ મેગી', intent: 'sale', lines: [[24, 3]] },
  { l: 'gu', k: 'num', t: 'અડધો કિલો ગોળ', intent: 'sale', lines: [[29, 0.5]] },
  { l: 'gu', k: 'num', t: 'પા કિલો જીરું', intent: 'sale', lines: [[27, 0.25]] },
  { l: 'gu', k: 'udhar', t: 'અનિલ કુમાર ને બે કિલો પોહા ઉધાર', intent: 'udhar', lines: [[23, 2]], party: 201, method: 'udhar' },
  { l: 'gu', k: 'pay', t: 'પૂજા શર્મા એ પાંચ સો રૂપિયા ચૂકવ્યા', intent: 'payment', lines: [], party: 202, amount: 500 },
  { l: 'gu', k: 'pay', t: 'સુરેશ ચવ્હાણ એ ત્રણસો રૂપિયા જમા કર્યા', intent: 'payment', lines: [], party: 204, amount: 300 },
  { l: 'gu', k: 'num', t: 'સાત ઈંડા', intent: 'sale', lines: [[34, 7]] },
  { l: 'gu', k: 'dozen', t: 'એક ડઝન ઈંડા', intent: 'sale', lines: [[34, 12]] },
  { l: 'gu', k: 'dozen', t: 'બે ડઝન ઈંડા', intent: 'sale', lines: [[34, 24]] },
  { l: 'gu', k: 'unit', t: 'માખણ એક પેકેટ', intent: 'sale', lines: [[33, 1]] },
  { l: 'gu', k: 'num', t: 'રવો પાંચ કિલો', intent: 'sale', lines: [[28, 5]] },
  { l: 'gu', k: 'num', t: 'સાબુદાણા દોઢ કિલો', intent: 'sale', lines: [[30, 1.5]] },
  { l: 'gu', k: 'unit', t: '250 ગ્રામ હળદર', intent: 'sale', lines: [[31, 0.25]] },
  { l: 'gu', k: 'udhar', t: 'ફરીદા બેગમ ને બે કિલો રવો ઉધાર', intent: 'udhar', lines: [[28, 2]], party: 203, method: 'udhar' },
  { l: 'gu', k: 'udhar', t: 'લતા મહેતા ને એક ગોળ ઉધાર', intent: 'udhar', lines: [[29, 1]], party: 205, method: 'udhar' },
  { l: 'gu', k: 'list', t: 'અનિલ ને બે તુવેર દાળ અને એક પોહા', intent: 'sale', lines: [[22, 2], [23, 1]], party: 201 },
  { l: 'gu', k: 'num', t: 'ડેટોલ સાબુ ત્રણ', intent: 'sale', lines: [[32, 3]] },
  { l: 'gu', k: 'unit', t: 'નારિયેળ તેલ બે લીટર', intent: 'sale', lines: [[26, 2]] },
  { l: 'gu', k: 'stock', t: 'સ્ટોક માં વીસ કિલો બેસન ઉમેરો', intent: 'stock_in', lines: [[21, 20]] },
  { l: 'gu', k: 'stock', t: 'માલ આવ્યો દોઢ કિલો જીરું', intent: 'stock_in', lines: [[27, 1.5]] },
  { l: 'gu', k: 'none', t: 'આજે કંઈ વેચ્યું નહીં', intent: 'none', lines: [] },
  { l: 'gu', k: 'party', t: 'સુરેશ ને ત્રણ કિલો બેસન', intent: 'sale', lines: [[21, 3]], party: 204 },
  { l: 'gu', k: 'udhar', t: 'પૂજા ને ત્રણ પેકેટ મેગી ઉધાર', intent: 'udhar', lines: [[24, 3]], party: 202, method: 'udhar' },
  { l: 'gu', k: 'unit', t: 'પાર્લે જી દસ પેકેટ', intent: 'sale', lines: [[25, 10]] },
  { l: 'gu', k: 'list', t: 'બે કિલો બેસન, એક કિલો રવો', intent: 'sale', lines: [[21, 2], [28, 1]] },
  { l: 'gu', k: 'list', t: 'પાંચ ઈંડા અને બે માખણ', intent: 'sale', lines: [[34, 5], [33, 2]] },
  { l: 'gu', k: 'num', t: 'હળદર અડધો કિલો', intent: 'sale', lines: [[31, 0.5]] },
  { l: 'gu', k: 'udhar', t: 'અનિલ કુમાર ના નામે બે પોહા ઉધાર', intent: 'udhar', lines: [[23, 2]], party: 201, method: 'udhar' },
  { l: 'gu', k: 'neg', t: 'ખાંડ પાંચ કિલો', intent: 'none', lines: [] },
  { l: 'gu', k: 'asr', t: 'બેસન ત્રણ કિલો', intent: 'sale', lines: [[21, 3]] },

  // ---- Hinglish (romanised Hindi) ----
  { l: 'hg', k: 'num', t: 'do kilo besan', intent: 'sale', lines: [[21, 2]] },
  { l: 'hg', k: 'num', t: 'ek kilo toor dal', intent: 'sale', lines: [[22, 1]] },
  { l: 'hg', k: 'unit', t: 'teen packet maggi', intent: 'sale', lines: [[24, 3]] },
  { l: 'hg', k: 'num', t: 'aadha kilo gud', intent: 'sale', lines: [[29, 0.5]] },
  { l: 'hg', k: 'num', t: 'paav kilo jeera', intent: 'sale', lines: [[27, 0.25]] },
  { l: 'hg', k: 'udhar', t: 'Anil ko do kilo poha udhar likho', intent: 'udhar', lines: [[23, 2]], party: 201, method: 'udhar' },
  { l: 'hg', k: 'pay', t: 'Pooja ne paanch sau diye', intent: 'payment', lines: [], party: 202, amount: 500 },
  { l: 'hg', k: 'pay', t: 'Suresh ne teen sau jama kiye', intent: 'payment', lines: [], party: 204, amount: 300 },
  { l: 'hg', k: 'num', t: 'saat ande', intent: 'sale', lines: [[34, 7]] },
  { l: 'hg', k: 'dozen', t: 'do darjan ande', intent: 'sale', lines: [[34, 24]] },
  { l: 'hg', k: 'dozen', t: 'ek darjan ande', intent: 'sale', lines: [[34, 12]] },
  { l: 'hg', k: 'unit', t: 'butter ek pack', intent: 'sale', lines: [[33, 1]] },
  { l: 'hg', k: 'num', t: 'rava paanch kilo', intent: 'sale', lines: [[28, 5]] },
  { l: 'hg', k: 'num', t: 'sabudana dedh kilo', intent: 'sale', lines: [[30, 1.5]] },
  { l: 'hg', k: 'unit', t: 'haldi 250 gram', intent: 'sale', lines: [[31, 0.25]] },
  { l: 'hg', k: 'udhar', t: 'Farida ko do kilo rava udhar', intent: 'udhar', lines: [[28, 2]], party: 203, method: 'udhar' },
  { l: 'hg', k: 'udhar', t: 'Lata ko ek gud udhar', intent: 'udhar', lines: [[29, 1]], party: 205, method: 'udhar' },
  { l: 'hg', k: 'list', t: 'Anil ko do toor dal aur ek poha', intent: 'sale', lines: [[22, 2], [23, 1]], party: 201 },
  { l: 'hg', k: 'unit', t: 'dettol soap teen', intent: 'sale', lines: [[32, 3]] },
  { l: 'hg', k: 'unit', t: 'nariyal tel do litre', intent: 'sale', lines: [[26, 2]] },
  { l: 'hg', k: 'stock', t: 'stock mein bees kilo besan add karo', intent: 'stock_in', lines: [[21, 20]] },
  { l: 'hg', k: 'stock', t: 'maal aaya dedh kilo jeera', intent: 'stock_in', lines: [[27, 1.5]] },
  { l: 'hg', k: 'none', t: 'aaj kuch nahi becha', intent: 'none', lines: [] },
  { l: 'hg', k: 'party', t: 'Suresh ko teen kilo besan', intent: 'sale', lines: [[21, 3]], party: 204 },
  { l: 'hg', k: 'udhar', t: 'Pooja ko teen packet maggi udhar', intent: 'udhar', lines: [[24, 3]], party: 202, method: 'udhar' },
  { l: 'hg', k: 'unit', t: 'parle g das packet', intent: 'sale', lines: [[25, 10]] },
  { l: 'hg', k: 'udhar', t: 'Anil ka udhar do packet parle', intent: 'udhar', lines: [[25, 2]], party: 201, method: 'udhar' },
  { l: 'hg', k: 'pay', t: 'Pooja sharma ka paanch sau baki jama', intent: 'payment', lines: [], party: 202, amount: 500 },
  { l: 'hg', k: 'none', t: 'bill banao', intent: 'none', lines: [] },
  { l: 'hg', k: 'asr', t: 'bessan teen kilo', intent: 'sale', lines: [[21, 3]] },
  { l: 'hg', k: 'asr', t: 'lata mehta ko ek kilo jaggery udhar', intent: 'udhar', lines: [[29, 1]], party: 205, method: 'udhar' },
  { l: 'hg', k: 'neg', t: 'chini paanch kilo', intent: 'none', lines: [] },
  { l: 'hg', k: 'asr', t: 'pooja ko paanch sau rupees diye', intent: 'payment', lines: [], party: 202, amount: 500 }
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
console.log('== voice held-out set 5: ' + C.length + ' phrases, different shop, not used for tuning');
console.log('by language: ' + Object.keys(byLang).map(l => l + ' ' + byLang[l].ok + '/' + byLang[l].n).join(', '));
console.log('by kind: ' + Object.keys(byCat).map(k => k + ' ' + byCat[k].ok + '/' + byCat[k].n).join(', '));
if (DETAIL) for (const f of fails) console.log('  MISS [' + f.c.l + '] ' + f.c.t + ' -> ' + f.miss.join(', '));
console.log('== voice-heldout-5: PASS=' + (C.length - fails.length) + ' FAIL=' + fails.length + ' (' + pct(C.length - fails.length, C.length) + ')');
process.exit(0);
