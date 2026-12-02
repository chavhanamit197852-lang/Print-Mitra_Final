export type PrintJobStatus =
  | "Preparing"
  | "Queued"
  | "Printing"
  | "Printed"
  | "Failed"
  | "Cancelled";

export type PrinterConnectionState =
  | "not_configured"
  | "connected"
  | "disconnected"
  | "error";

export type PrinterConnection = {
  configured: boolean;
  state: PrinterConnectionState;
  printerName: string | null;
  message: string;
};

export type PrinterDevice = {
  id: string;
  name: string;
  connection: "usb" | "network" | "wifi" | "unknown";
};

export type PrinterDocumentSettings = {
  color: "Black & White" | "Colour";
  sides: "Single" | "Double-sided";
  paperSize: "A4" | "A3" | "Letter";
  orientation: "Portrait" | "Landscape";
  copies: number;
  pageRange: "All pages" | "Custom pages";
  customPageRange: string;
  quality: "Standard" | "Premium";
  binding: "None" | "Spiral" | "Stapling";
};

export type PrinterJobDocument = {
  itemId: string;
  documentId: string;
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
  requestedCopies: number;
  settings: PrinterDocumentSettings;
};

export type PrinterJobProgress = {
  status: "Queued" | "Printing" | "Printed" | "Failed" | "Cancelled";
  percent: number | null;
  message: string | null;
  error: string | null;
  confirmedPrinted: boolean;
};

export type PrinterJobSubmission = {
  externalJobId: string;
  progress: PrinterJobProgress;
  confirmedPrinted: boolean;
};

export type PrinterJobRequest = {
  id: string;
  orderId: string;
  shopId: string;
  documents: PrinterJobDocument[];
};

export interface PrinterService {
  getConnectionStatus(shopId: string): Promise<PrinterConnection>;
  discoverPrinters(shopId: string): Promise<PrinterDevice[]>;
  sendPrintJob(
    job: PrinterJobRequest,
    onProgress: (progress: PrinterJobProgress) => Promise<void>
  ): Promise<PrinterJobSubmission>;
  getJobProgress(externalJobId: string): Promise<PrinterJobProgress>;
  cancelPrintJob(externalJobId: string): Promise<void>;
}

type PrinterServiceProvider = () => PrinterService | null;

let printerServiceProvider: PrinterServiceProvider = () => null;

export function registerPrinterServiceProvider(provider: PrinterServiceProvider) {
  printerServiceProvider = provider;
}

export function getPrinterService(): PrinterService | null {
  return printerServiceProvider();
}

export async function getPrinterConnection(shopId: string): Promise<PrinterConnection> {
  const service = getPrinterService();
  if (!service) {
    return {
      configured: false,
      state: "not_configured",
      printerName: null,
      message: "No printer integration is configured for this shop.",
    };
  }

  return service.getConnectionStatus(shopId);
}
