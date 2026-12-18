// Pinned model names and aliases, including regional variants. See docs/devices.md.
// The offline compatibility page reads these same rows. Keep each row valid JSON.
// prettier-ignore
export const families = [
  ["button","无线按键","Buttons","SNZB-01 SNZB-01-KF SNZB-01P SNZB-01M"],
  ["contact","门窗","Contacts","SNZB-04 SNZB-04P SNZB-04PR2 SNZT-04P"],
  ["motion","人体移动","Motion","SNZB-03 SNZB-03P SNZB-03PR2 SNZT-03P"],
  ["presence","人体存在","Presence","MG1_5RZ SNZB-06P SNZB-06P24"],
  ["alarm","报警器","Sirens","SNZB-09P"],
  ["environment","温湿度","Temperature & humidity","SNZB-02 SNZB-02B SNZB-02D SNZB-02DR2 SNZB-02LD SNZB-02M SNZB-02P SNZB-02UL SNZB-02WD SNZT-02B TH03-z"],
  ["soil","土壤监测","Soil sensors","SS-Z2N"],
  ["leak","水浸","Water leaks","SNZB-05 SNZB-05P"],
  ["switch","开关与继电器","Switches & relays","BASICZBR3 ZBMINI ZBMINI-L ZBMINIL2 ZBMINIR2 MINI-ZBD MINI-ZB1GS MINI-ZB1GSP MINI-ZB2GS MINI-ZB2GS-L ZBM5-1C-120 ZBM5-2C-120 ZBM5-3C-120 ZBM5-1C-80/86 ZBM5-2C-80/86 ZBM5-3C-80/86"],
  ["plug","智能插座","Smart plugs","S26R2ZB S31ZB S40ZBTPB S60ZBTPF S60ZBTPG S61SZBTPB SA-028/SA-029 Z111PL0H-1JX ZBMicro BASIC-ZB1GSP"],
  ["meter","电力监测","Power meters","MINI-ZB1GP"],
  ["dimmer","调光","Dimmers","MINI-ZBDIM"],
  ["cover","窗帘与卷帘","Covers","ZBCurtain MINI-ZBRBS"],
  ["climate","温控","Climate","TRVZB TRV-ZBT TRV-ZBL TP-WGZBA"],
  ["valve","水阀","Water valves","SWV SWV-ZFE SWV-ZFU SWV-ZF2 SWV-ZNE SWV-ZNU"],
  ["router","Zigbee 路由器","Zigbee routers","NSPanelP-Router Dongle-PMG24 Dongle-M Dongle-LMG21 Dongle-PP10 Dongle-MP10 ZBDongle-E ZBDongle-P CAM-Router"]
];

export const dedicated = new Set(
  "SNZB-01M SNZB-01P SNZB-03P SNZB-03PR2 SNZT-03P SNZB-04P SNZB-04PR2 SNZT-04P SNZB-06P SNZB-06P24 SNZB-09P".split(
    " ",
  ),
);
export const generic = "@entities";
export const catalog = new Map();
const names = new Map();
for (const [group, zh, en, models] of families) {
  for (const id of models.split(" ")) {
    catalog.set(id, {
      group,
      zh,
      en,
      photo: id === "TH03-z" ? null : id.replaceAll("/", "-"),
    });
    names.set(id.toUpperCase(), id);
  }
}
// These are device-reported IDs. A shared name such as DS01 needs the vendor check too.
export const aliases = {
  "Cuber ZLI Router": "NSPanelP-Router",
  "01MINIZB": "ZBMINI",
  "S31 Lite zb": "S31ZB",
  S40LITE: "S40ZBTPB",
  "Dongle-PMG24_ZBRouter": "Dongle-PMG24",
  "DONGLE-E_R": "ZBDongle-E",
  "DONGLE-E": "ZBDongle-E",
  "Dongle-M_ZBRouter": "Dongle-M",
  "Dongle-LMG21_ZBRouter": "Dongle-LMG21",
  "Dongle-MP10_ZBRouter": "Dongle-MP10",
  "SA-029-1": "SA-028/SA-029",
  "SA-028-1": "SA-028/SA-029",
  KF01: "SNZB-01-KF",
  "KF-01": "SNZB-01-KF",
  WB01: "SNZB-01",
  "WB-01": "SNZB-01",
  DS01: "SNZB-04",
  TH01: "SNZB-02",
  MS01: "SNZB-03",
  MSO1: "SNZB-03",
  "SNZB-01_eWeLink": "SNZB-01",
  "SNZB-02_eWeLink": "SNZB-02",
  "SNZB-03_eWeLink": "SNZB-03",
  "SNZB-04_eWeLink": "SNZB-04",
  "CK-TLSR8656-SS5-01(7000)": "SNZB-01",
  "CK-TLSR8656-SS5-01(7014)": "SNZB-02",
  "CK-TLSR8656-SS5-01(7002)": "SNZB-03",
  "CK-TLSR8656-SS5-01(7003)": "SNZB-04",
  "CK-TLSR8656-SS5-01(7019)": "SNZB-05",
  "CK-TLSR8656-Z23SE11HW-01(7019)": "SNZB-05",
};
for (const [name, id] of Object.entries(aliases))
  names.set(name.toUpperCase(), id);

export function catalogModel(d, mqtt) {
  const brand = d?.manufacturer?.trim().toUpperCase();
  if (brand && !["SONOFF", "ITEAD", "EWELINK"].includes(brand)) return;
  // Z2M sets model to a description and model_id to the catalog SKU.
  const raw = (mqtt ? d.model_id || d.model : d.model || d.model_id)
    ?.trim()
    .toUpperCase();
  const id = names.get(raw);
  if (!id || (!brand && (mqtt || !dedicated.has(id)))) return;
  if (id === "TH03-z" && (mqtt || brand !== "SONOFF")) return;
  return id;
}

// Limit one-tap controls and incoming automation targets to ordinary outputs.
export function quickControl(group, ref) {
  return (
    ["plug", "switch", "dimmer"].includes(group) &&
    !ref.disabled_by &&
    !ref.hidden_by &&
    (!ref.translation_key ||
      ["switch", "relay", "outlet", "on_off", "light"].includes(
        ref.translation_key,
      )) &&
    !ref.entity_category &&
    /^(switch|light)\./.test(ref.entity_id)
  );
}
