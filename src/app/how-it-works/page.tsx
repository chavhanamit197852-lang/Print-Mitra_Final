import InfoPage from "@/components/InfoPage";

export default function HowItWorksPage() {
  return (
    <InfoPage
      title="How it works"
      description="Your print order follows three simple steps."
    >
      <p><strong>1. Choose a shop:</strong> Select an open printing shop where you want to collect your order.</p>
      <p><strong>2. Upload:</strong> Add your PDF, DOCX, JPG, or PNG documents and configure your print settings.</p>
      <p><strong>3. Collect with OTP:</strong> Show the generated OTP to the shop when your prints are ready.</p>
    </InfoPage>
  );
}
