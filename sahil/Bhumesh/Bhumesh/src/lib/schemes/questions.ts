import type { LocalizedText } from "./types";

/** Honest fallback: `doi` is labelled Hindi-based draft, not an approved Dogri translation. */
export function draftText(en: string, hi: string): LocalizedText {
  return { en, hi, doi: `डोगरी मसौदा (हिंदी-आधारित; समीक्षा बाकी): ${hi}` };
}

export interface SchemeQuestion {
  schemeId: string;
  /** Raw answer key sent in POST answers, not a reason/i18n key. */
  key: string;
  label: LocalizedText;
  hint?: LocalizedText;
}

function question(schemeId: string, key: string, en: string, hi: string, hint?: [string, string]): SchemeQuestion {
  return { schemeId, key, label: draftText(en, hi), ...(hint ? { hint: draftText(...hint) } : {}) };
}

/** Each label is a proposition: Yes=true, No=false, Unknown=null. Never ask for IDs. */
export const SCHEME_QUESTIONS: SchemeQuestion[] = [
  question("pmkisan", "cultivableLandOwnedByFamily", "My farmer family (husband, wife and minor children) owns cultivable land in State/UT land records.", "मेरे किसान परिवार (पति, पत्नी और नाबालिग बच्चे) के पास राज्य/यूटी के भूमि अभिलेखों में खेती योग्य भूमि का स्वामित्व है।"),
  question("pmkisan", "landInOwnName", "The cultivable land is recorded in my own name.", "खेती योग्य भूमि मेरे अपने नाम पर दर्ज है।", ["Plot area is not ownership proof. Land still in a father's/forefather's name does not qualify under the FAQ; succession is recognised.", "खेत का क्षेत्रफल स्वामित्व का प्रमाण नहीं है। FAQ के अनुसार पिता/पूर्वज के नाम पर दर्ज भूमि पर्याप्त नहीं; उत्तराधिकार मान्य है।"]),
  question("pmkisan", "notInstitutionalLandholder", "The landholder is not an institutional landholder.", "भूमिधारक कोई संस्थागत भूमिधारक नहीं है।"),
  question("pmkisan", "noConstitutionalPost", "No family member currently holds or formerly held a constitutional post.", "परिवार का कोई सदस्य वर्तमान या पूर्व संवैधानिक पदधारक नहीं है।"),
  question("pmkisan", "noElectedOffice", "No family member is a former/present Minister, MP, MLA, MLC, Mayor or District Panchayat Chairperson.", "परिवार का कोई सदस्य पूर्व/वर्तमान मंत्री, सांसद, विधायक, विधान परिषद सदस्य, महापौर या जिला पंचायत अध्यक्ष नहीं है।"),
  question("pmkisan", "noGovernmentEmployee", "No family member is a serving/retired officer or employee of a Central/State ministry, department, PSE, attached/autonomous office, or a regular local-body employee.", "परिवार का कोई सदस्य केंद्र/राज्य मंत्रालय, विभाग, सार्वजनिक क्षेत्र उद्यम, संबद्ध/स्वायत्त कार्यालय का सेवारत/सेवानिवृत्त अधिकारी या कर्मचारी, या स्थानीय निकाय का नियमित कर्मचारी नहीं है।", ["Answer No if any member is in this category, including MTS/Class IV/Group D; the next question checks the exception.", "इस श्रेणी में कोई सदस्य हो तो नहीं चुनें, MTS/कक्षा IV/समूह D सहित; अगला सवाल अपवाद जाँचता है।"]),
  question("pmkisan", "employeeMtsClassIvGroupDOnly", "Every family member in the government/PSE/autonomous/local-body employee category is MTS/Class IV/Group D (none is outside that exception).", "सरकारी/सार्वजनिक/स्वायत्त/स्थानीय निकाय कर्मचारी श्रेणी में परिवार के सभी सदस्य केवल MTS/कक्षा IV/समूह D हैं (कोई इस अपवाद से बाहर नहीं है)।", ["Used only when the preceding no-employee answer is No. If their categories are uncertain, choose Unknown.", "केवल तब लागू जब पिछले कर्मचारी-नहीं वाले सवाल का उत्तर नहीं हो। श्रेणी स्पष्ट न हो तो अज्ञात चुनें।"]),
  question("pmkisan", "noHighPension", "No family member receives a monthly pension of ₹10,000 or more.", "परिवार का कोई सदस्य ₹10,000 या अधिक मासिक पेंशन नहीं लेता।"),
  question("pmkisan", "pensionMtsClassIvGroupDOnly", "Every family member receiving a monthly pension of ₹10,000 or more is in the MTS/Class IV/Group D exception.", "₹10,000 या अधिक मासिक पेंशन लेने वाले परिवार के सभी सदस्य MTS/कक्षा IV/समूह D अपवाद में आते हैं।", ["Used only when noHighPension is No; one non-exempt high pensioner fails the condition.", "केवल तब लागू जब ऊँची पेंशन नहीं वाला उत्तर नहीं हो; एक भी गैर-अपवाद उच्च पेंशनधारक होने पर शर्त पूरी नहीं होती।"]),
  question("pmkisan", "noIncomeTax", "No family member paid income tax in the last assessment year.", "परिवार के किसी सदस्य ने पिछले आकलन वर्ष में आयकर नहीं चुकाया।"),
  question("pmkisan", "noPractisingProfessional", "No family member practises as a registered doctor, engineer, lawyer, chartered accountant or architect.", "परिवार का कोई सदस्य पंजीकृत डॉक्टर, इंजीनियर, वकील, चार्टर्ड अकाउंटेंट या वास्तुकार के रूप में पेशेवर काम नहीं करता।"),
  question("pmkisan", "eKycComplete", "The registered farmer's mandatory PM-KISAN e-KYC is complete.", "पंजीकृत किसान की अनिवार्य PM-KISAN ई-केवाईसी पूरी है।", ["Use the official portal/CSC/mobile/State-authorised route. This app does not perform e-KYC or collect Aadhaar.", "आधिकारिक पोर्टल/CSC/मोबाइल/राज्य-अधिकृत माध्यम का उपयोग करें। यह ऐप ई-केवाईसी नहीं करता और आधार नहीं लेता।"]),
  question("pmkisan", "bankAccountReady", "The bank account and IFSC required by PM-KISAN are ready for the official application.", "आधिकारिक PM-KISAN आवेदन के लिए आवश्यक बैंक खाता और IFSC तैयार हैं।", ["Readiness only: do not enter an account number or IFSC here.", "केवल तैयारी: यहाँ खाता संख्या या IFSC न भरें।"]),
  question("pmkisan", "aadhaarReady", "Aadhaar listed for PM-KISAN is ready for the official process.", "आधिकारिक PM-KISAN प्रक्रिया के लिए सूचीबद्ध आधार तैयार है।", ["The FAQ's J&K exemption ended 31 March 2020; any later exemption is unknown. Do not enter an Aadhaar number.", "FAQ का जम्मू-कश्मीर अपवाद 31 मार्च 2020 तक था; बाद का अपवाद अज्ञात है। आधार संख्या न भरें।"]),
  question("pmfby", "notifiedCropForArea", "The UT has notified my crop for this area and the relevant season under PMFBY.", "यूटी ने संबंधित मौसम और क्षेत्र में मेरी फसल को PMFBY के तहत अधिसूचित किया है।", ["Jammu's crop list was not verified in this snapshot; your answer does not remove that dataset gate.", "इस स्रोत-संकलन में जम्मू की फसल सूची सत्यापित नहीं; आपका उत्तर इस स्रोत-अंतर को नहीं हटाता।"]),
  question("pmfby", "insurableInterest", "I have an insurable interest in the notified crop.", "अधिसूचित फसल में मेरा बीमा योग्य हित है।"),
  question("pmfby", "landRecordsOrTenancyEvidence", "The land records or UT-defined tenancy/contract evidence for enrolment are ready.", "नामांकन के लिए भूमि अभिलेख या यूटी द्वारा निर्धारित किरायेदारी/अनुबंध प्रमाण तैयार हैं।"),
  question("pmfby", "aadhaarOrEnrolmentProofReady", "Aadhaar is ready, or I have enrolled for Aadhaar and have the required enrolment proof while awaiting the ID.", "आधार तैयार है, या आधार के लिए नामांकन कर लिया है और आधार आने तक आवश्यक नामांकन प्रमाण उपलब्ध है।", ["Guidelines 2023 s.6.4.1–6.4.3. Readiness only; do not enter any Aadhaar/enrolment number.", "दिशानिर्देश 2023 खंड 6.4.1–6.4.3। केवल तैयारी; आधार/नामांकन संख्या न भरें।"]),
  question("kcc", "ownerCultivator", "I am an owner cultivator (individual or joint borrower).", "मैं स्वामी-कृषक हूँ (व्यक्तिगत या संयुक्त उधारकर्ता)।"),
  question("kcc", "tenantOrSharecropper", "I am a tenant farmer, oral lessee or sharecropper.", "मैं किरायेदार किसान, मौखिक पट्टेदार या बटाईदार हूँ।"),
  question("kcc", "shgJlgMember", "I am a member of an SHG/JLG of farmers or cultivators in these classes.", "मैं इन श्रेणियों के किसानों/कृषकों के स्वयं सहायता/संयुक्त देयता समूह का सदस्य हूँ।"),
  question("kcc", "bankKycReady", "The lending bank has confirmed its KYC requirements and I am ready to meet them.", "ऋणदाता बैंक ने अपनी केवाईसी आवश्यकताएँ बताई हैं और मैं उन्हें पूरा करने के लिए तैयार हूँ।", ["Exact bank document list/Aadhaar requirement is unknown in this snapshot; no identifiers are collected.", "इस संकलन में बैंक की सटीक दस्तावेज़ सूची/आधार आवश्यकता अज्ञात है; कोई पहचान संख्या नहीं ली जाती।"]),
  question("shc", "samplingCoversArea", "The agriculture department has confirmed that the current soil sampling cycle covers my farm area.", "कृषि विभाग ने पुष्टि की है कि वर्तमान मिट्टी नमूना चक्र में मेरे खेत का क्षेत्र शामिल है।", ["An existing Soil Health Card is not required to obtain one.", "नया कार्ड पाने के लिए पहले से मृदा स्वास्थ्य कार्ड होना आवश्यक नहीं।"]),
  question("pmkusum-b", "offGridSite", "The pump site is off-grid, where grid electricity supply is not available.", "पंप का स्थान ऑफ-ग्रिड है, जहाँ ग्रिड बिजली आपूर्ति उपलब्ध नहीं है।"),
  question("pmkusum-b", "standalonePumpOrReplacement", "I plan a standalone solar agriculture pump or replacement of an existing diesel pump/irrigation system.", "मैं स्वतंत्र सौर कृषि पंप लगाने या मौजूदा डीज़ल पंप/सिंचाई प्रणाली बदलने की योजना बना रहा हूँ।"),
  question("pmkusum-b", "statePortalRegistered", "My registration on the J&K PM-KUSUM portal is complete.", "जम्मू-कश्मीर PM-KUSUM पोर्टल पर मेरा पंजीकरण पूरा है।"),
  question("hadp", "portalRegistered", "My registration on the official HADP/Kisan Sathi portal is complete.", "आधिकारिक HADP/किसान साथी पोर्टल पर मेरा पंजीकरण पूरा है।"),
];
