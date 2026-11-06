import InfoPage from "@/components/InfoPage";

export default function TermsPage() {
  return (
    <InfoPage
      title="Terms & conditions"
      description="These terms explain the basic rules for using PrintMitra to upload documents and collect printed orders."
    >
      <p><strong>Using the service:</strong> You are responsible for uploading documents that you own or are authorized to print. Do not upload unlawful or harmful content.</p>
      <p><strong>Files and orders:</strong> Check your document, print settings, selected shop, and order details before submitting an order. Availability and pricing may vary by shop.</p>
      <p><strong>Collection:</strong> Keep your collection OTP private and show it only to the selected shop when collecting your order.</p>
      <p><strong>Support:</strong> If an order has a problem, contact customer service with your order ID so we can investigate and assist you.</p>
    </InfoPage>
  );
}
