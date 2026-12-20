// The redaction code sets LiveDoc ships (docs/specs/035-pdf-documents/redaction-and-protection.md "Redaction codes"),
// as Acrobat ships them: the exemptions of the U.S. Freedom of Information Act, 5 U.S.C. § 552(b), and of the U.S.
// Privacy Act, 5 U.S.C. § 552a. Each meaning is the statute's own text, shortened; U.S. statutes are in the public
// domain. Pure data.
import type { RedactionCode, ShippedRedactionCodeSet } from './redaction-codes';

export type ShippedRedactionCodes = {
  readonly shipped: ShippedRedactionCodeSet;
  readonly name: string;
  readonly codes: readonly RedactionCode[];
};

const FOIA: readonly RedactionCode[] = [
  {
    code: '(b)(1)',
    meaning:
      'Classified in the interest of national defense or foreign policy under an Executive order',
  },
  {
    code: '(b)(2)',
    meaning: 'Related solely to the internal personnel rules and practices of an agency',
  },
  { code: '(b)(3)', meaning: 'Specifically exempted from disclosure by another statute' },
  {
    code: '(b)(4)',
    meaning:
      'Trade secrets and commercial or financial information obtained from a person and privileged or confidential',
  },
  {
    code: '(b)(5)',
    meaning:
      'Inter-agency or intra-agency memorandums or letters that would not be available by law to a party other than an agency in litigation with the agency',
  },
  {
    code: '(b)(6)',
    meaning:
      'Personnel and medical files and similar files whose disclosure would be a clearly unwarranted invasion of personal privacy',
  },
  { code: '(b)(7)', meaning: 'Records or information compiled for law enforcement purposes' },
  {
    code: '(b)(7)(A)',
    meaning:
      'Law enforcement records whose disclosure could reasonably be expected to interfere with enforcement proceedings',
  },
  {
    code: '(b)(7)(B)',
    meaning:
      'Law enforcement records whose disclosure would deprive a person of a right to a fair trial or an impartial adjudication',
  },
  {
    code: '(b)(7)(C)',
    meaning:
      'Law enforcement records whose disclosure could reasonably be expected to be an unwarranted invasion of personal privacy',
  },
  {
    code: '(b)(7)(D)',
    meaning:
      'Law enforcement records whose disclosure could reasonably be expected to disclose the identity of a confidential source',
  },
  {
    code: '(b)(7)(E)',
    meaning:
      'Law enforcement records whose disclosure would disclose techniques and procedures for law enforcement investigations or prosecutions',
  },
  {
    code: '(b)(7)(F)',
    meaning:
      'Law enforcement records whose disclosure could reasonably be expected to endanger the life or physical safety of any individual',
  },
  {
    code: '(b)(8)',
    meaning:
      'Contained in or related to examination, operating or condition reports of an agency responsible for the regulation or supervision of financial institutions',
  },
  {
    code: '(b)(9)',
    meaning: 'Geological and geophysical information and data, including maps, concerning wells',
  },
];

const PRIVACY_ACT: readonly RedactionCode[] = [
  {
    code: '(d)(5)',
    meaning: 'Information compiled in reasonable anticipation of a civil action or proceeding',
  },
  { code: '(j)(1)', meaning: 'Maintained by the Central Intelligence Agency' },
  {
    code: '(j)(2)',
    meaning:
      'Maintained by an agency or component whose principal function is the enforcement of criminal laws',
  },
  { code: '(k)(1)', meaning: 'Subject to the provisions of section 552(b)(1): classified' },
  {
    code: '(k)(2)',
    meaning:
      'Investigatory material compiled for law enforcement purposes, other than material within (j)(2)',
  },
  {
    code: '(k)(3)',
    meaning:
      'Maintained in connection with providing protective services to the President of the United States or other individuals under 18 U.S.C. § 3056',
  },
  {
    code: '(k)(4)',
    meaning: 'Required by statute to be maintained and used solely as statistical records',
  },
  {
    code: '(k)(5)',
    meaning:
      'Investigatory material compiled solely to determine suitability, eligibility or qualifications for Federal civilian employment, military service, Federal contracts or access to classified information, where it would reveal a confidential source',
  },
  {
    code: '(k)(6)',
    meaning:
      'Testing or examination material used solely to determine qualifications for appointment or promotion in the Federal service, where its disclosure would compromise the testing',
  },
  {
    code: '(k)(7)',
    meaning:
      'Evaluation material used to determine potential for promotion in the armed services, where it would reveal a confidential source',
  },
];

/** The shipped sets, in the order they are given: FOIA, then the Privacy Act. */
export const SHIPPED_REDACTION_CODES: readonly ShippedRedactionCodes[] = [
  { shipped: 'foia', name: 'U.S. FOIA', codes: FOIA },
  { shipped: 'privacy-act', name: 'U.S. Privacy Act', codes: PRIVACY_ACT },
];
