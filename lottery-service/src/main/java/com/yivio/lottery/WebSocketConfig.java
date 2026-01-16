package com.yivio.lottery;

import com.yivio.lottery.websocket.UserWebSocketHandler;
import com.yivio.lottery.websocket.DisplayWebSocketHandler;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;

@Configuration
@EnableWebSocket
public class WebSocketConfig implements WebSocketConfigurer {

    private final DisplayWebSocketHandler displayWebSocketHandler;
    private final UserWebSocketHandler userWebSocketHandler;

    public WebSocketConfig(DisplayWebSocketHandler displayWebSocketHandler,
                           UserWebSocketHandler clientWebSocketHandler) {
        this.displayWebSocketHandler = displayWebSocketHandler;
        this.userWebSocketHandler = clientWebSocketHandler;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        registry.addHandler(displayWebSocketHandler, "/display")
                .addHandler(userWebSocketHandler, "/user")
                .setAllowedOrigins("*");
    }
}
