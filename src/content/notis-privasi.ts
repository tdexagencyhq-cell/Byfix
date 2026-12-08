/** PDPA privacy notice (BM + English). Bump NOTICE_VERSION whenever the wording changes. */
export const NOTICE_VERSION = "2026-12-v1";

export const DPO = {
  title: "Pegawai Perlindungan Data / Data Protection Officer",
  name: "Owner, BYFIX SDN BHD",
  phone: "011-5894 9041",
  // TODO owner: emel DPO
  email: "",
} as const;

export interface NoticeSection {
  heading: string;
  body: string[];
}

export const NOTICE_BM: NoticeSection[] = [
  {
    heading: "Data yang kami kumpul",
    body: [
      "Nama, nombor telefon (dan nombor alternatif), emel dan alamat (pilihan), butiran peranti dan kerosakan, gambar peranti sebelum dan selepas repair, tandatangan anda, serta password/corak peranti jika anda memilih untuk memberikannya. Kami tidak mengumpul gambar atau nombor kad pengenalan.",
    ],
  },
  {
    heading: "Tujuan",
    body: [
      "Untuk menjalankan servis repair anda: mendaftar, mendiagnosis dan membaiki peranti, memaklumkan status melalui WhatsApp, mengeluarkan invois dan jaminan, serta mengendalikan tuntutan jaminan. Promosi hanya dihantar jika anda menandakan persetujuan berasingan (pilihan) dan boleh ditarik balik bila-bila masa.",
    ],
  },
  {
    heading: "Pihak yang menerima data",
    body: [
      "Meta Platforms (WhatsApp Business) untuk menghantar mesej; pembekal pengehosan dan storan awan kami untuk menyimpan data dan gambar; sistem perakaunan kami untuk invois; dan pihak berkuasa jika dikehendaki oleh undang-undang. Data anda tidak dijual.",
    ],
  },
  {
    heading: "Tempoh simpanan",
    body: [
      "Password peranti dipadam apabila repair selesai atau dibatalkan. Rekod servis disimpan selama tempoh jaminan dan tempoh yang dikehendaki undang-undang (termasuk perakaunan), kemudian dipadam atau dianonimkan.",
    ],
  },
  {
    heading: "Hak anda",
    body: [
      "Anda berhak meminta akses kepada, pembetulan, atau penarikan balik persetujuan ke atas data peribadi anda. Hubungi Pegawai Perlindungan Data kami: Owner, BYFIX SDN BHD, 011-5894 9041.",
    ],
  },
];

export const NOTICE_EN: NoticeSection[] = [
  {
    heading: "Data we collect",
    body: [
      "Name, phone number (and alternate number), email and address (optional), device and fault details, before/after photos of the device, your signature, and the device password/pattern if you choose to provide it. We do not collect photos or numbers of identity cards.",
    ],
  },
  {
    heading: "Purposes",
    body: [
      "To carry out your repair: registration, diagnosis and repair, status updates via WhatsApp, invoices and warranty, and handling warranty claims. Promotions are sent only if you give separate (optional) consent, which you may withdraw at any time.",
    ],
  },
  {
    heading: "Recipients",
    body: [
      "Meta Platforms (WhatsApp Business) to deliver messages; our cloud hosting and storage providers to store data and photos; our accounting system for invoices; and authorities where required by law. Your data is never sold.",
    ],
  },
  {
    heading: "Retention",
    body: [
      "Device passwords are deleted once the repair is completed or cancelled. Service records are kept for the warranty period and as required by law (including accounting), then deleted or anonymised.",
    ],
  },
  {
    heading: "Your rights",
    body: [
      "You may request access to, correction of, or withdrawal of consent for your personal data. Contact our Data Protection Officer: Owner, BYFIX SDN BHD, 011-5894 9041.",
    ],
  },
];
