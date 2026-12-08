import type { PublicReferralRecord } from "./api"

export type PdfSection = { heading: string; rows: Array<[string, unknown]> }

const display = (value: unknown): string => value === null || value === undefined || value === "" ? "Not recorded" : String(value)
const date = (value: unknown): string => {
  if (!value) return "Not recorded"
  const parsed = new Date(String(value))
  return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toLocaleString()
}

export function publicReferralSections(record: PublicReferralRecord): PdfSection[] {
  const patient = record.patient
  const pregnancy = record.obstetric_info
  const vitals = pregnancy?.latest_vitals
  return [
    { heading: "Transfer details", rows: [
      ["Referral ID", record.referral_id], ["Status", record.status], ["Date referred", date(record.date_referred)],
      ["Referring facility", record.referring_facility?.name], ["Referring address", record.referring_facility?.address],
      ["Referring contact", record.referring_facility?.contact], ["Destination facility", record.destination_facility?.name],
      ["Destination address", record.destination_facility?.address], ["Destination contact", record.destination_facility?.contact],
      ["Date responded", date(record.date_responded)], ["Response notes", record.response_notes], ["Outcome", record.outcome],
    ] },
    { heading: "Patient information", rows: [
      ["Patient", patient?.name], ["Age", patient?.age], ["Date of birth", date(patient?.birth_date)],
      ["Contact number", patient?.phone], ["Civil status", patient?.civil_status], ["Blood type", patient?.blood_type],
      ["Family serial no.", patient?.family_serial_no], ["Address", patient?.address],
    ] },
    { heading: "Reason for referral and clinical handover", rows: [
      ["Clinical summary and referral reason", record.reason], ["Chief complaint", vitals?.chief_complaint],
      ["Risk level", vitals?.risk_level], ["Danger signs", vitals?.danger_signs],
      ["Clinical alerts", record.cdss_alerts?.map((alert) => `${display(alert.alert_type)}: ${display(alert.alert_message)}`).join("; ")],
    ] },
    { heading: "Pregnancy history", rows: [
      ["Gravida", pregnancy?.gravida], ["Parity", pregnancy?.parity], ["Gestational age (weeks)", vitals?.gestational_age_weeks],
      ["LMP", date(pregnancy?.lmp_date)], ["EDD", date(pregnancy?.edd_date)], ["Pregnancy status", pregnancy?.pregnancy_status],
      ["Previous delivery", pregnancy?.previous_delivery_history], ["Co-morbidities", pregnancy?.co_morbidities],
    ] },
    { heading: "Latest maternal vitals", rows: [
      ["Visit date", date(vitals?.visit_date)], ["Blood pressure", vitals?.bp], ["Pulse rate", vitals?.pulse_rate],
      ["Temperature", vitals?.temp], ["Fundal height", vitals?.fundic_height], ["Fetal heart tone", vitals?.fetal_heart_tone],
    ] },
    { heading: "Prenatal visits", rows: record.prenatal_visits?.length ? record.prenatal_visits.map((visit, index) => [
      `Visit ${index + 1}`, `${date(visit.visit_date)} | ${display(visit.age_of_gestation_weeks)} weeks | BP ${display(visit.bp_systolic)}/${display(visit.bp_diastolic)} | Risk ${display(visit.risk_level_assessed)} | ${display(visit.chief_complaint)}`,
    ]) : [["Visits", "None shared"]] },
    { heading: "Health records", rows: record.lab_screenings?.length ? record.lab_screenings.map((item, index) => [
      `Record ${index + 1}`, `${display(item.screening_type)} | ${date(item.date_of_screening)} | Result: ${display(item.result)} | Notes: ${display(item.remarks)} | Attachment: ${item.file_url ? "Included separately when available" : "None"}`,
    ]) : [["Records", "None shared"]] },
    { heading: "Prescriptions and supplements", rows: record.supplements?.length ? record.supplements.map((item, index) => [
      `Item ${index + 1}`, `${display(item.supplement_type)} | ${date(item.date_given)} | Quantity: ${display(item.tablets_given_count)} | ${item.is_completed ? "Completed" : "Active"}`,
    ]) : [["Items", "None shared"]] },
    { heading: "Delivery outcomes", rows: record.delivery_outcomes?.length ? record.delivery_outcomes.map((item, index) => [
      `Delivery ${index + 1}`, `${date(item.delivery_date)} | ${display(item.place_of_delivery)} | ${display(item.mode_of_delivery)} | Maternal outcome: ${display(item.maternal_outcome)} | Newborns: ${item.newbornRecords?.length ?? 0}`,
    ]) : [["Outcomes", "None shared"]] },
    { heading: "Appointments", rows: record.appointments?.length ? record.appointments.map((item, index) => [
      `Appointment ${index + 1}`, `${date(item.appointment_date)} ${display(item.appointment_time)} | ${display(item.appointment_type)} | ${display(item.reason)} | ${display(item.status)}`,
    ]) : [["Appointments", "None shared"]] },
    { heading: "Previous referrals", rows: record.previous_referrals?.length ? record.previous_referrals.map((item, index) => [
      `Referral ${index + 1}`, `${date(item.date_referred)} | ${display(item.status)} | ${display(item.reason)} | ${display(item.fromFacility?.facility_name)} to ${display(item.toFacility?.facility_name || item.external_facility_name)}`,
    ]) : [["Previous referrals", "None shared"]] },
  ]
}

const ascii = (value: unknown) => display(value).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7e\n]/g, "-")
const pdfEscape = (value: string) => value.replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)")

export function createReferralPdf(title: string, sections: PdfSection[]): Blob {
  const pages: string[][] = [[]]
  let y = 790
  const addPage = () => { pages.push([]); y = 790 }
  const line = (text: string, size = 10, bold = false, indent = 0) => {
    if (y < 48) addPage()
    pages[pages.length - 1].push(`BT /F${bold ? 2 : 1} ${size} Tf 1 0 0 1 ${42 + indent} ${y} Tm (${pdfEscape(text)}) Tj ET`)
    y -= size + 5
  }
  const wrap = (text: string, width: number) => {
    const lines: string[] = []
    for (const paragraph of text.split("\n")) {
      let current = ""
      for (const word of paragraph.split(/\s+/)) {
        if ((current + " " + word).length > width && current) { lines.push(current); current = "" }
        current += (current ? " " : "") + word
      }
      lines.push(current)
    }
    return lines
  }
  wrap(ascii(title), 65).forEach((part) => line(part, 17, true))
  y -= 12
  for (const section of sections) {
    if (y < 90) addPage()
    line(ascii(section.heading), 12, true)
    y -= 3
    for (const [label, value] of section.rows) {
      const content = `${ascii(label)}: ${ascii(value)}`
      for (const part of wrap(content, 92)) line(part, 9, false, 6)
      y -= 2
    }
    y -= 10
  }
  const objects: string[] = ["", "", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>"]
  const pageRefs: number[] = []
  for (const content of pages) {
    const stream = content.join("\n")
    const contentRef = objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`)
    const pageRef = objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentRef} 0 R >>`)
    pageRefs.push(pageRef)
  }
  objects[1] = `<< /Type /Pages /Kids [${pageRefs.map((ref) => `${ref} 0 R`).join(" ")}] /Count ${pageRefs.length} >>`
  objects[0] = "<< /Type /Catalog /Pages 2 0 R >>"
  let result = "%PDF-1.4\n"
  const offsets = [0]
  objects.forEach((object, index) => { offsets.push(result.length); result += `${index + 1} 0 obj\n${object}\nendobj\n` })
  const xref = result.length
  result += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  offsets.slice(1).forEach((offset) => { result += `${String(offset).padStart(10, "0")} 00000 n \n` })
  result += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`
  return new Blob([result], { type: "application/pdf" })
}
