import InfoPage from "@/components/InfoPage";

export default function HelpPage() {
  return (
    <InfoPage
      title="Help center"
      description="Find quick answers for uploading documents and collecting your prints."
    >
      <p>Supported formats are PDF, JPG, and PNG. Each file can be up to 15 MB.</p>
      <p>If an upload fails, check the file type and size, then try again with a stable connection.</p>
      <p>For order-specific support, contact our customer service team with your order ID.</p>
    </InfoPage>
  );
}
