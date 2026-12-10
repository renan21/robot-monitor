package br.com.robotmonitor;

import java.time.Clock;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;

@SpringBootApplication
@EnableConfigurationProperties(RobotProperties.class)
public class RobotMonitorApplication {
    public static void main(String[] args) {
        SpringApplication.run(RobotMonitorApplication.class, args);
    }

    @Bean
    Clock robotClock(RobotProperties properties) {
        return Clock.system(properties.zone());
    }

    @Bean
    ApplicationRunner collectOnStartup(CollectionService service) {
        return args -> service.collect();
    }
}
