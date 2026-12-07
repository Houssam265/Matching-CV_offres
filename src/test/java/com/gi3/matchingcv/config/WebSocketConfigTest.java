package com.gi3.matchingcv.config;

import org.junit.jupiter.api.Test;
import org.springframework.messaging.Message;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.MessageBuilder;
import org.springframework.security.access.AccessDeniedException;

import java.security.Principal;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Abonnements temps réel : seules les files personnelles sont accessibles, et rien ne peut être publié. */
class WebSocketConfigTest {

    private final WebSocketConfig.AbonnementsInterceptor interceptor = new WebSocketConfig.AbonnementsInterceptor();
    private static final Principal UTILISATEUR = () -> "42";

    private static Message<byte[]> trame(StompCommand commande, String destination, Principal user) {
        StompHeaderAccessor accessor = StompHeaderAccessor.create(commande);
        if (destination != null) accessor.setDestination(destination);
        accessor.setUser(user);
        accessor.setLeaveMutable(true);
        return MessageBuilder.createMessage(new byte[0], accessor.getMessageHeaders());
    }

    @Test
    void lesDeuxFilesPersonnellesSontAccessibles() {
        assertThatCode(() -> interceptor.preSend(trame(StompCommand.SUBSCRIBE, "/user/queue/notifications", UTILISATEUR), null))
                .doesNotThrowAnyException();
        assertThatCode(() -> interceptor.preSend(trame(StompCommand.SUBSCRIBE, "/user/queue/events", UTILISATEUR), null))
                .doesNotThrowAnyException();
    }

    @Test
    void lesAutresDestinationsEtLesEnvoisSontRefuses() {
        assertThatThrownBy(() -> interceptor.preSend(trame(StompCommand.SUBSCRIBE, "/queue/notifications", UTILISATEUR), null))
                .isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> interceptor.preSend(trame(StompCommand.SUBSCRIBE, "/user/7/queue/events", UTILISATEUR), null))
                .isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> interceptor.preSend(trame(StompCommand.SEND, "/app/chat", UTILISATEUR), null))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void unClientAnonymeEstRefuse() {
        assertThatThrownBy(() -> interceptor.preSend(trame(StompCommand.CONNECT, null, null), null))
                .isInstanceOf(AccessDeniedException.class);
    }
}
