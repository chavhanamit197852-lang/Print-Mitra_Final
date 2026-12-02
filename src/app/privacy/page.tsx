import InfoPage from "@/components/InfoPage";

export default function PrivacyPage() {
  return (
    <InfoPage
      title="Privacy policy"
      description="Your documents and account details should remain private and handled responsibly."
    >
      <p>
        Uploaded documents are saved in private server-side storage for order
        processing. Only upload documents you are authorized to print, and keep
        your collection OTP private until you reach the selected shop.
      </p>
      <p>
        PrintMitra does not process online payments in this app. Confirm any
        payment arrangements directly with your selected printing shop.
      </p>
    </InfoPage>
  );
}
