export type EquipmentModel = {
  id: string;
  brand: "Ricoh";
  family: "MP_C" | "IM_C";
  name: string;
  ppm: number;
  formats: string[];
  android: boolean;
  duplexScanner: boolean;
  finisher: boolean;
};

export const equipmentModels: EquipmentModel[] = [
  { id: "mp-c306", brand: "Ricoh", family: "MP_C", name: "Ricoh MP C306", ppm: 30, formats: ["A5", "A4"], android: true, duplexScanner: false, finisher: false },
  { id: "mp-c307", brand: "Ricoh", family: "MP_C", name: "Ricoh MP C307", ppm: 30, formats: ["A5", "A4"], android: true, duplexScanner: true, finisher: false },
  { id: "mp-c406", brand: "Ricoh", family: "MP_C", name: "Ricoh MP C406", ppm: 40, formats: ["A5", "A4"], android: true, duplexScanner: false, finisher: false },
  { id: "mp-c407", brand: "Ricoh", family: "MP_C", name: "Ricoh MP C407", ppm: 40, formats: ["A5", "A4"], android: true, duplexScanner: false, finisher: false },
  { id: "mp-c401", brand: "Ricoh", family: "MP_C", name: "Ricoh MP C401", ppm: 40, formats: ["A5", "A4", "Oficio"], android: false, duplexScanner: false, finisher: false },
  { id: "mp-c3001", brand: "Ricoh", family: "MP_C", name: "Ricoh MP C3001", ppm: 30, formats: ["A5", "A4", "A3"], android: false, duplexScanner: false, finisher: false },
  { id: "mp-c3501", brand: "Ricoh", family: "MP_C", name: "Ricoh MP C3501", ppm: 35, formats: ["A5", "A4", "A3"], android: false, duplexScanner: false, finisher: false },
  { id: "mp-c4501", brand: "Ricoh", family: "MP_C", name: "Ricoh MP C4501", ppm: 45, formats: ["A5", "A4", "A3"], android: false, duplexScanner: false, finisher: false },
  { id: "mp-c5501", brand: "Ricoh", family: "MP_C", name: "Ricoh MP C5501", ppm: 55, formats: ["A5", "A4", "A3"], android: false, duplexScanner: false, finisher: false },
  { id: "mp-c2003", brand: "Ricoh", family: "MP_C", name: "Ricoh MP C2003", ppm: 20, formats: ["A5", "A4", "A3", "SRA3"], android: false, duplexScanner: false, finisher: false },
  { id: "mp-c2503", brand: "Ricoh", family: "MP_C", name: "Ricoh MP C2503", ppm: 25, formats: ["A5", "A4", "A3", "SRA3"], android: false, duplexScanner: false, finisher: false },
  { id: "mp-c3003", brand: "Ricoh", family: "MP_C", name: "Ricoh MP C3003", ppm: 30, formats: ["A5", "A4", "A3", "SRA3"], android: false, duplexScanner: false, finisher: false },
  { id: "mp-c3503", brand: "Ricoh", family: "MP_C", name: "Ricoh MP C3503", ppm: 35, formats: ["A5", "A4", "A3", "SRA3"], android: false, duplexScanner: false, finisher: false },
  { id: "mp-c4503", brand: "Ricoh", family: "MP_C", name: "Ricoh MP C4503", ppm: 45, formats: ["A5", "A4", "A3", "SRA3"], android: false, duplexScanner: true, finisher: false },
  { id: "mp-c5503", brand: "Ricoh", family: "MP_C", name: "Ricoh MP C5503", ppm: 55, formats: ["A5", "A4", "A3", "SRA3"], android: false, duplexScanner: true, finisher: false },
  { id: "mp-c6003", brand: "Ricoh", family: "MP_C", name: "Ricoh MP C6003", ppm: 60, formats: ["A5", "A4", "A3", "SRA3"], android: false, duplexScanner: true, finisher: false },
  { id: "mp-c6503", brand: "Ricoh", family: "MP_C", name: "Ricoh MP C6503", ppm: 65, formats: ["A5", "A4", "A3", "SRA3"], android: false, duplexScanner: true, finisher: true },
  { id: "mp-c2004", brand: "Ricoh", family: "MP_C", name: "Ricoh MP C2004", ppm: 20, formats: ["A6", "A5", "A4", "A3", "SRA3"], android: true, duplexScanner: false, finisher: false },
  { id: "mp-c2004ex", brand: "Ricoh", family: "MP_C", name: "Ricoh MP C2004EX", ppm: 20, formats: ["A6", "A5", "A4", "A3", "SRA3"], android: true, duplexScanner: false, finisher: false },
  { id: "mp-c2504", brand: "Ricoh", family: "MP_C", name: "Ricoh MP C2504", ppm: 25, formats: ["A6", "A5", "A4", "A3", "SRA3"], android: true, duplexScanner: false, finisher: false },
  { id: "mp-c2504ex", brand: "Ricoh", family: "MP_C", name: "Ricoh MP C2504EX", ppm: 25, formats: ["A6", "A5", "A4", "A3", "SRA3"], android: true, duplexScanner: false, finisher: false },
  { id: "mp-c3004", brand: "Ricoh", family: "MP_C", name: "Ricoh MP C3004", ppm: 30, formats: ["A6", "A5", "A4", "A3", "SRA3"], android: true, duplexScanner: true, finisher: false },
  { id: "mp-c3004ex", brand: "Ricoh", family: "MP_C", name: "Ricoh MP C3004EX", ppm: 30, formats: ["A6", "A5", "A4", "A3", "SRA3"], android: true, duplexScanner: true, finisher: false },
  { id: "mp-c3504", brand: "Ricoh", family: "MP_C", name: "Ricoh MP C3504", ppm: 35, formats: ["A6", "A5", "A4", "A3", "SRA3"], android: true, duplexScanner: true, finisher: false },
  { id: "mp-c3504ex", brand: "Ricoh", family: "MP_C", name: "Ricoh MP C3504EX", ppm: 35, formats: ["A6", "A5", "A4", "A3", "SRA3"], android: true, duplexScanner: true, finisher: false },
  { id: "mp-c4504", brand: "Ricoh", family: "MP_C", name: "Ricoh MP C4504", ppm: 45, formats: ["A6", "A5", "A4", "A3", "SRA3"], android: true, duplexScanner: true, finisher: false },
  { id: "mp-c4504ex", brand: "Ricoh", family: "MP_C", name: "Ricoh MP C4504EX", ppm: 45, formats: ["A6", "A5", "A4", "A3", "SRA3"], android: true, duplexScanner: true, finisher: false },
  { id: "mp-c6004", brand: "Ricoh", family: "MP_C", name: "Ricoh MP C6004", ppm: 60, formats: ["A6", "A5", "A4", "A3", "SRA3"], android: true, duplexScanner: true, finisher: false },
  { id: "mp-c6004ex", brand: "Ricoh", family: "MP_C", name: "Ricoh MP C6004EX", ppm: 60, formats: ["A6", "A5", "A4", "A3", "SRA3"], android: true, duplexScanner: true, finisher: false },
  { id: "im-c300", brand: "Ricoh", family: "IM_C", name: "Ricoh IM C300", ppm: 30, formats: ["A5", "A4"], android: true, duplexScanner: true, finisher: false },
  { id: "im-c400", brand: "Ricoh", family: "IM_C", name: "Ricoh IM C400", ppm: 45, formats: ["A5", "A4"], android: true, duplexScanner: true, finisher: false },
  { id: "im-c2000", brand: "Ricoh", family: "IM_C", name: "Ricoh IM C2000", ppm: 20, formats: ["A6", "A5", "A4", "A3", "SRA3"], android: true, duplexScanner: false, finisher: false },
  { id: "im-c2500", brand: "Ricoh", family: "IM_C", name: "Ricoh IM C2500", ppm: 25, formats: ["A6", "A5", "A4", "A3", "SRA3"], android: true, duplexScanner: false, finisher: false },
  { id: "im-c3000", brand: "Ricoh", family: "IM_C", name: "Ricoh IM C3000", ppm: 30, formats: ["A6", "A5", "A4", "A3", "SRA3"], android: true, duplexScanner: true, finisher: false },
  { id: "im-c3500", brand: "Ricoh", family: "IM_C", name: "Ricoh IM C3500", ppm: 35, formats: ["A6", "A5", "A4", "A3", "SRA3"], android: true, duplexScanner: true, finisher: false },
  { id: "im-c4500", brand: "Ricoh", family: "IM_C", name: "Ricoh IM C4500", ppm: 45, formats: ["A6", "A5", "A4", "A3", "SRA3"], android: true, duplexScanner: true, finisher: false },
  { id: "im-c6000", brand: "Ricoh", family: "IM_C", name: "Ricoh IM C6000", ppm: 60, formats: ["A6", "A5", "A4", "A3", "SRA3"], android: true, duplexScanner: true, finisher: false },
];
