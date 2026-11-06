import InfoPage from "@/components/InfoPage";

export default function PrivacyPage() {
  return (
    <InfoPage
      title="Privacy policy"
      description="Your documents and account details should remain private and handled responsibly."
    >
      <p>Only upload documents you are authorized to print. Keep your collection OTP private until you reach the selected shop.</p>
      <p>This demo interface does not connect to a production storage or payment service yet.</p>
    </InfoPage>
  );
}
