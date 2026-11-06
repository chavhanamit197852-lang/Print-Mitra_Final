import InfoPage from "@/components/InfoPage";

export default function HowItWorksPage() {
  return (
    <InfoPage
      title="How it works"
      description="Your print order follows three simple steps."
    >
      <p><strong>1. Upload:</strong> Add your PDF, JPG, or PNG documents.</p>
      <p><strong>2. Choose a shop:</strong> Select a convenient printing shop and your preferred settings.</p>
      <p><strong>3. Collect with OTP:</strong> Show the generated OTP to the shop when your prints are ready.</p>
    </InfoPage>
  );
}
