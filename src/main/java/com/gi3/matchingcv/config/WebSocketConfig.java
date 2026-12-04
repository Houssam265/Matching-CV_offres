package com.gi3.matchingcv.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.config.ChannelRegistration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.socket.config.annotation.EnableWebSocketMessageBroker;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;

import java.util.Set;

/**
 * Temps réel (STOMP sur WebSocket, repli SockJS) : le serveur pousse vers chaque utilisateur connecté
 * ses notifications et les événements d'interface (statuts, messages). Les clients ne publient rien.
 */
@Configuration
@EnableWebSocketMessageBroker
public class WebSocketConfig implements WebSocketMessageBrokerConfigurer {

    /** Seules files auxquelles un client peut s'abonner : ses propres files personnelles. */
    static final Set<String> ABONNEMENTS_AUTORISES = Set.of("/user/queue/notifications", "/user/queue/events");

    @Override
    public void configureMessageBroker(MessageBrokerRegistry config) {
        config.enableSimpleBroker("/queue");
        config.setApplicationDestinationPrefixes("/app");
        config.setUserDestinationPrefix("/user");
    }

    @Override
    public void registerStompEndpoints(StompEndpointRegistry registry) {
        registry.addEndpoint("/ws").withSockJS();
        registry.addEndpoint("/ws");
    }

    @Override
    public void configureClientInboundChannel(ChannelRegistration registration) {
        registration.interceptors(new AbonnementsInterceptor());
    }

    /** Refuse les clients anonymes, tout envoi de message et tout abonnement hors des files personnelles. */
    static final class AbonnementsInterceptor implements ChannelInterceptor {
        @Override
        public Message<?> preSend(Message<?> message, MessageChannel channel) {
            var accessor = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
            if (accessor == null) return message;
            if (accessor.getUser() == null) throw new AccessDeniedException("Connexion requise.");
            if (accessor.getCommand() == StompCommand.SEND
                    || (accessor.getCommand() == StompCommand.SUBSCRIBE && !ABONNEMENTS_AUTORISES.contains(accessor.getDestination())))
                throw new AccessDeniedException("Destination interdite.");
            return message;
        }
    }
}
