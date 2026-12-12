import {
  Body,
  Button,
  Column,
  Container,
  Head,
  Heading,
  Html,
  Preview,
  Row,
  Section,
  Text
} from "@react-email/components";

import {
  introText,
  previewProps,
  previewText,
  type ConfirmEmailProps
} from "../shared.ts";

// Colours and fonts every email client renders: no web fonts, no
// background images, no CSS gradients (Gmail and Outlook drop them).
const red = "#b3282d";
const green = "#1f4d3a";
const gold = "#e8c46a";
const cream = "#fbf7ef";
const ink = "#2b2b2b";
const serif = "Georgia, 'Times New Roman', serif";

/** A candy-cane stripe built from table cells, which survives every client. */
function CandyCane() {
  return (
    <Row>
      {Array.from({ length: 20 }, (_, i) => (
        <Column
          key={i}
          style={{
            height: "8px",
            fontSize: 0,
            lineHeight: 0,
            backgroundColor: i % 2 ? "#ffffff" : red
          }}
        >
          &nbsp;
        </Column>
      ))}
    </Row>
  );
}

export default function ConfirmEmail(props: ConfirmEmailProps) {
  const { kind, addressLines, confirmUrl, year, fromName } = props;
  return (
    <Html lang="en">
      <Head />
      <Preview>{previewText(props)}</Preview>
      <Body
        style={{
          margin: 0,
          padding: "24px 0",
          backgroundColor: "#efe7d8",
          fontFamily: serif,
          color: ink
        }}
      >
        <Container
          style={{
            maxWidth: "560px",
            backgroundColor: "#ffffff",
            borderRadius: "12px",
            overflow: "hidden",
            border: `1px solid #e2d6bf`
          }}
        >
          <CandyCane />

          <Section
            style={{
              backgroundColor: green,
              padding: "28px 32px 24px",
              textAlign: "center"
            }}
          >
            <Text
              style={{
                margin: 0,
                fontSize: "28px",
                lineHeight: "32px",
                letterSpacing: "6px"
              }}
            >
              🎄
            </Text>
            <Heading
              as="h1"
              style={{
                margin: "8px 0 4px",
                fontFamily: serif,
                fontSize: "28px",
                lineHeight: "34px",
                fontWeight: "normal",
                color: cream
              }}
            >
              {kind === "reminder"
                ? "A friendly reminder"
                : "Season's Greetings"}
            </Heading>
            <Text
              style={{
                margin: "0 0 10px",
                fontSize: "18px",
                lineHeight: "24px",
                fontStyle: "italic",
                color: cream
              }}
            >
              from {fromName}
            </Text>
            <Text
              style={{
                margin: 0,
                fontSize: "14px",
                letterSpacing: "4px",
                color: gold
              }}
            >
              ❄ {year} HOLIDAY CARDS ❄
            </Text>
          </Section>

          <Section style={{ padding: "28px 32px 8px" }}>
            <Text style={paragraph}>Hi!</Text>
            <Text style={paragraph}>{introText(props)}</Text>

            {addressLines.length ? (
              <>
                <Text style={{ ...paragraph, marginBottom: "8px" }}>
                  Here's what we have:
                </Text>
                <Section
                  style={{
                    backgroundColor: cream,
                    border: `2px dashed ${red}`,
                    borderRadius: "10px",
                    padding: "14px 20px"
                  }}
                >
                  <Text
                    style={{
                      margin: "0 0 6px",
                      fontSize: "12px",
                      letterSpacing: "2px",
                      color: red
                    }}
                  >
                    🎁 WHERE YOUR CARD IS GOING
                  </Text>
                  <Text
                    style={{ margin: 0, fontSize: "17px", lineHeight: "26px" }}
                  >
                    {addressLines.flatMap((line, i) =>
                      i ? [<br key={i} />, line] : [line]
                    )}
                  </Text>
                </Section>
              </>
            ) : (
              <Text style={paragraph}>
                We don't have a mailing address for you yet.
              </Text>
            )}

            <Section style={{ textAlign: "center", padding: "24px 0 4px" }}>
              <Button
                href={confirmUrl}
                style={{
                  backgroundColor: red,
                  color: "#ffffff",
                  fontFamily: serif,
                  fontSize: "17px",
                  borderRadius: "999px",
                  padding: "14px 28px",
                  textDecoration: "none",
                  border: `2px solid ${gold}`
                }}
              >
                Confirm or update my address
              </Button>
              <Text
                style={{
                  margin: "10px 0 0",
                  fontSize: "13px",
                  color: "#6b6b6b"
                }}
              >
                It takes about 10 seconds.
              </Text>
            </Section>

            <Text style={{ ...paragraph, marginTop: "24px" }}>
              Thanks, and merry Christmas!
              <br />
              {fromName}
            </Text>
          </Section>

          <Section
            style={{
              backgroundColor: cream,
              padding: "14px 32px",
              textAlign: "center",
              borderTop: "1px solid #efe7d8"
            }}
          >
            <Text style={{ margin: 0, fontSize: "18px", letterSpacing: "8px" }}>
              🎄❄🎁❄🎄
            </Text>
            <Text
              style={{ margin: "6px 0 0", fontSize: "12px", color: "#7a7a7a" }}
            >
              You're getting this because you're on our holiday card list.
            </Text>
          </Section>

          <CandyCane />
        </Container>
      </Body>
    </Html>
  );
}

const paragraph = {
  margin: "0 0 16px",
  fontSize: "16px",
  lineHeight: "25px"
};

ConfirmEmail.PreviewProps = previewProps;
