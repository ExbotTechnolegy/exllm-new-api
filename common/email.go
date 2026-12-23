package common

import (
	"bytes"
	"crypto/tls"
	"encoding/base64"
	"fmt"
	"mime"
	"mime/multipart"
	"net"
	"net/smtp"
	"net/textproto"
	"slices"
	"strings"
	"time"
)

func generateMessageID() (string, error) {
	split := strings.Split(SMTPFrom, "@")
	if len(split) < 2 {
		return "", fmt.Errorf("invalid SMTP account")
	}
	domain := strings.Split(SMTPFrom, "@")[1]
	return fmt.Sprintf("<%d.%s@%s>", time.Now().UnixNano(), GetRandomString(12), domain), nil
}

func shouldUseSMTPLoginAuth() bool {
	if SMTPForceAuthLogin {
		return true
	}
	return isOutlookServer(SMTPAccount) || slices.Contains(EmailLoginAuthServerList, SMTPServer)
}

func getSMTPAuth() smtp.Auth {
	return AutoSMTPAuth(SMTPAccount, SMTPToken)
}

func shouldAuthenticateSMTP() bool {
	return SMTPAccount != "" && SMTPToken != ""
}

func smtpTLSConfig() *tls.Config {
	return &tls.Config{
		ServerName:         SMTPServer,
		InsecureSkipVerify: SMTPInsecureSkipVerify, // #nosec G402 -- admin-controlled SMTP compatibility option.
	}
}

func newSMTPClient(addr string) (*smtp.Client, error) {
	deadline := time.Now().Add(20 * time.Second)
	conn, err := net.DialTimeout("tcp", addr, 10*time.Second)
	if err != nil {
		return nil, err
	}
	if err := conn.SetDeadline(deadline); err != nil {
		_ = conn.Close()
		return nil, err
	}
	implicitTLS := SMTPSSLEnabled || (SMTPPort == 465 && !SMTPStartTLSEnabled)
	if implicitTLS {
		conn = tls.Client(conn, smtpTLSConfig())
	}
	client, err := smtp.NewClient(conn, SMTPServer)
	if err != nil {
		_ = conn.Close()
		return nil, err
	}

	if SMTPStartTLSEnabled && !implicitTLS {
		startTLSSupported, _ := client.Extension("STARTTLS")
		if !startTLSSupported {
			_ = client.Close()
			return nil, fmt.Errorf("SMTP server does not support STARTTLS")
		}
		if err := client.StartTLS(smtpTLSConfig()); err != nil {
			_ = client.Close()
			return nil, err
		}
	}

	return client, nil
}

func SendEmail(subject string, receiver string, content string) error {
	return sendEmail(subject, receiver, content, nil)
}

type emailAttachment struct {
	Filename string `json:"filename"`
	Content  []byte `json:"content"`
}

func SendEmailWithPDF(subject, receiver, content, filename string, pdf []byte) error {
	if len(pdf) == 0 || filename == "" || strings.ContainsAny(filename, "\r\n\x00") {
		return fmt.Errorf("invalid PDF attachment")
	}
	return sendEmail(subject, receiver, content, []emailAttachment{{Filename: filename, Content: pdf}})
}

func writeBase64Part(writer *multipart.Writer, headers textproto.MIMEHeader, content []byte) error {
	headers.Set("Content-Transfer-Encoding", "base64")
	part, err := writer.CreatePart(headers)
	if err != nil {
		return err
	}
	// Each 57-byte block encodes to one 76-character MIME line.
	var line [78]byte
	for block := range slices.Chunk(content, 57) {
		encoded := base64.StdEncoding.AppendEncode(line[:0], block)
		if _, err := part.Write(append(encoded, '\r', '\n')); err != nil {
			return err
		}
	}
	return nil
}

func writePDFEmail(body *bytes.Buffer, content string, attachments []emailAttachment) error {
	writer := multipart.NewWriter(body)
	fmt.Fprintf(body, "MIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=%q\r\n\r\n", writer.Boundary())
	html := textproto.MIMEHeader{"Content-Type": {"text/html; charset=UTF-8"}}
	if err := writeBase64Part(writer, html, []byte(content)); err != nil {
		return err
	}
	for _, attachment := range attachments {
		headers := textproto.MIMEHeader{
			"Content-Type":        {"application/pdf"},
			"Content-Disposition": {mime.FormatMediaType("attachment", map[string]string{"filename": attachment.Filename})},
		}
		if err := writeBase64Part(writer, headers, attachment.Content); err != nil {
			return err
		}
	}
	return writer.Close()
}

func sendEmail(subject, receiver, content string, attachments []emailAttachment) error {
	OptionMapRWMutex.RLock()
	provider := OptionMap["EmailProvider"]
	resendKey := OptionMap["ResendApiKey"]
	resendFrom := OptionMap["ResendFrom"]
	OptionMapRWMutex.RUnlock()
	// One selector controls delivery. Never fall back to a second provider:
	// a failed response does not prove that the first provider did not send.
	switch provider {
	case "resend":
		return sendResendEmail(resendKey, resendFrom, subject, receiver, content, attachments)
	case "", "smtp": // Preserve existing installations without a selector.
	default:
		return NewMessage("Email sending method must be SMTP or Resend")
	}
	if SMTPFrom == "" { // for compatibility
		SMTPFrom = SMTPAccount
	}
	id, err2 := generateMessageID()
	if err2 != nil {
		return err2
	}
	if SMTPServer == "" && SMTPAccount == "" {
		return NewMessage("SMTP server is not configured")
	}
	encodedSubject := fmt.Sprintf("=?UTF-8?B?%s?=", base64.StdEncoding.EncodeToString([]byte(subject)))
	var mail bytes.Buffer
	fmt.Fprintf(&mail, "To: %s\r\n"+
		"From: %s <%s>\r\n"+
		"Subject: %s\r\n"+
		"Date: %s\r\n"+
		"Message-ID: %s\r\n",
		receiver, SystemName, SMTPFrom, encodedSubject, time.Now().Format(time.RFC1123Z), id)
	if len(attachments) == 0 {
		fmt.Fprintf(&mail, "Content-Type: text/html; charset=UTF-8\r\n\r\n%s\r\n", content)
	} else if err := writePDFEmail(&mail, content, attachments); err != nil {
		return err
	}
	auth := getSMTPAuth()
	addr := fmt.Sprintf("%s:%d", SMTPServer, SMTPPort)
	to := strings.Split(receiver, ";")
	var err error
	client, err := newSMTPClient(addr)
	if err != nil {
		return err
	}
	defer client.Close()
	if shouldAuthenticateSMTP() {
		if err = client.Auth(auth); err != nil {
			return err
		}
	}
	if err = client.Mail(SMTPFrom); err != nil {
		return err
	}
	for _, receiver := range to {
		if err = client.Rcpt(receiver); err != nil {
			return err
		}
	}
	w, err := client.Data()
	if err != nil {
		return err
	}
	_, err = w.Write(mail.Bytes())
	if err != nil {
		return err
	}
	err = w.Close()
	if err != nil {
		return err
	}
	// After DATA is accepted, a failed QUIT must not prompt a duplicate invoice.
	err = client.Quit()
	if len(attachments) > 0 {
		return nil
	}
	if err != nil {
		SysError(LogText("failed to send email to %s: %v", receiver, err))
	}
	return err
}
