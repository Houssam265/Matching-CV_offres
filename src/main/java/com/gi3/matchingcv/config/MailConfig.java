package com.gi3.matchingcv.config;

import jakarta.mail.MessagingException;
import jakarta.mail.internet.MimeMessage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.mail.MailException;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.JavaMailSenderImpl;

import java.nio.charset.StandardCharsets;
import java.util.Properties;

/**
 * Serveur SMTP défini dans .env (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, MAIL_FROM).
 * Sans SMTP_HOST, aucun expéditeur n'existe : l'application fonctionne, seules les notifications
 * internes sont envoyées et la récupération de compte indique que l'email n'est pas configuré.
 * <p>
 * Si le port 587 (STARTTLS) est bloqué par le réseau, l'envoi bascule automatiquement sur le port 465
 * (SSL direct) du même serveur, puis s'y tient tant qu'il fonctionne.
 */
@Configuration
public class MailConfig {

    private static final Logger log = LoggerFactory.getLogger(MailConfig.class);

    @Bean
    @ConditionalOnExpression("!'${app.mail.host:}'.isBlank()")
    JavaMailSender javaMailSender(@Value("${app.mail.host}") String host,
                                  @Value("${app.mail.port:587}") int port,
                                  @Value("${app.mail.username:}") String username,
                                  @Value("${app.mail.password:}") String password,
                                  @Value("${app.mail.starttls:true}") boolean starttls) {
        SmtpAvecSecours sender = new SmtpAvecSecours();
        configurer(sender, host, port, username, password, starttls);
        if (port != 465) {
            JavaMailSenderImpl secours = new JavaMailSenderImpl();
            configurer(secours, host, 465, username, password, false);
            sender.secours = secours;
        }
        return sender;
    }

    private static void configurer(JavaMailSenderImpl sender, String host, int port, String username, String password, boolean starttls) {
        sender.setHost(host.strip());
        sender.setPort(port);
        sender.setDefaultEncoding(StandardCharsets.UTF_8.name());
        Properties props = sender.getJavaMailProperties();
        props.put("mail.transport.protocol", "smtp");
        props.put("mail.smtp.connectiontimeout", "10000");
        props.put("mail.smtp.timeout", "15000");
        props.put("mail.smtp.writetimeout", "15000");
        if (!username.isBlank()) {
            sender.setUsername(username.strip());
            sender.setPassword(password);
            props.put("mail.smtp.auth", "true");
        }
        if (port == 465) {
            props.put("mail.smtp.ssl.enable", "true");
            props.put("mail.smtp.ssl.checkserveridentity", "true");
        } else if (starttls) {
            props.put("mail.smtp.starttls.enable", "true");
            props.put("mail.smtp.starttls.required", "true");
        }
    }

    /** Expéditeur principal ; en cas d'échec de connexion, réessaie sur le port 465. */
    static final class SmtpAvecSecours extends JavaMailSenderImpl {
        JavaMailSenderImpl secours;
        private volatile boolean utiliserSecours;

        @Override
        protected void doSend(MimeMessage[] messages, Object[] originaux) throws MailException {
            if (secours != null && utiliserSecours) {
                secours.send(messages);
                return;
            }
            try {
                super.doSend(messages, originaux);
            } catch (MailSendException e) {
                if (secours == null || !echecDeConnexion(e)) throw e;
                log.warn("Serveur SMTP injoignable sur le port {} : nouvel essai sur le port 465 (SSL).", getPort());
                secours.send(messages);
                utiliserSecours = true;
                log.info("Envoi des emails par le port 465 (SSL) pour la suite.");
            }
        }

        private static boolean echecDeConnexion(MailSendException e) {
            if (e.getFailedMessages().isEmpty() && e.getMessage() != null && e.getMessage().contains("connection failed")) return true;
            for (Exception cause : e.getFailedMessages().values()) {
                if (cause instanceof MessagingException m && (m.getClass().getSimpleName().equals("MailConnectException")
                        || m.getNextException() instanceof java.net.SocketTimeoutException
                        || m.getNextException() instanceof java.net.ConnectException)) return true;
            }
            return e.getMessage() != null && e.getMessage().contains("connection failed");
        }
    }
}
