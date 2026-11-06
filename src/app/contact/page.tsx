import InfoPage from "@/components/InfoPage";

export default function ContactPage() {
  return (
    <InfoPage
      title="Customer service"
      description="We are here to help with uploads, order updates, and OTP collection."
    >
      <p>Email us at <a className="font-semibold text-[#F28C28] hover:underline" href="mailto:support@printmitra.example">support@printmitra.example</a>.</p>
      <p>Please include your order ID and a short description so we can assist you quickly.</p>
    </InfoPage>
  );
}
