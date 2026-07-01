import time
import threading
import logging
from sqlalchemy import text
from app.core.connection_manager import manager
from app.core.internal_db import SessionLocalInternal
from app.models import Metric, AlertRule, Alert, MetricHistory

logger = logging.getLogger("alert_engine")
logging.basicConfig(level=logging.INFO)

# Global flag to control the background thread execution
_running = False
_thread = None

def evaluate_metrics():
    """
    Background worker function that periodically checks metrics and evaluates alert rules.
    """
    global _running
    logger.info("Alert Evaluation Engine started.")
    
    while _running:
        db = SessionLocalInternal()
        try:
            # Check if target database is connected
            if not manager.is_connected():
                logger.debug("Target database not connected. Skipping alert evaluation.")
                time.sleep(5)
                continue

            # Fetch all configured metrics
            metrics = db.query(Metric).all()
            if not metrics:
                time.sleep(5)
                continue

            target_engine = manager.get_engine()
            
            # Execute queries on target database
            for metric in metrics:
                try:
                    with target_engine.connect() as target_conn:
                        # Build query dynamically
                        col = metric.column_name if metric.column_name else "*"
                        query_str = f"SELECT {metric.operation}({col}) FROM {metric.table_name}"
                        if metric.condition:
                            query_str += f" WHERE {metric.condition}"
                        
                        # Execute query on target PostgreSQL database
                        result = target_conn.execute(text(query_str)).scalar()
                        
                        # Handle null values (e.g., SUM on empty column)
                        new_value = float(result) if result is not None else 0.0
                        
                        # Update current value in SQLite
                        metric.current_value = new_value
                        metric.error_message = None
                        db.add(metric)
                        db.commit()

                        # Evaluate Rules for this metric
                        evaluate_rules_for_metric(db, metric, new_value)
                        
                        # Record in history
                        history_entry = MetricHistory(metric_id=metric.id, value=new_value)
                        db.add(history_entry)
                        db.commit()

                except Exception as e:
                    db.rollback()
                    error_msg = str(e)
                    logger.error(f"Error evaluating metric '{metric.name}' (ID: {metric.id}): {error_msg}")
                    try:
                        db.query(Metric).filter(Metric.id == metric.id).update({
                            Metric.current_value: None,
                            Metric.error_message: error_msg
                        })
                        db.commit()
                    except Exception as inner_e:
                        logger.error(f"Failed to write error message for metric '{metric.name}': {str(inner_e)}")
                        db.rollback()
                        
        except Exception as e:
            logger.error(f"Alert Engine core loop encountered an error: {str(e)}")
        finally:
            db.close()
            
        # Sleep for a bit before checking again
        time.sleep(5)

def evaluate_rules_for_metric(db, metric, current_value):
    """
    Evaluates rules for a given metric and raises alerts if thresholds are breached.
    """
    active_rules = db.query(AlertRule).filter(
        AlertRule.metric_id == metric.id,
        AlertRule.is_active == True
    ).all()

    for rule in active_rules:
        trigger_alert = False
        message = ""

        # Case 1: ABOVE
        if rule.rule_type == "ABOVE":
            if rule.threshold_value is not None and current_value > rule.threshold_value:
                trigger_alert = True
                message = f"Metric '{metric.name}' value ({current_value}) went ABOVE threshold ({rule.threshold_value}) on table '{metric.table_name}'."

        # Case 2: BELOW
        elif rule.rule_type == "BELOW":
            if rule.threshold_value is not None and current_value < rule.threshold_value:
                trigger_alert = True
                message = f"Metric '{metric.name}' value ({current_value}) went BELOW threshold ({rule.threshold_value}) on table '{metric.table_name}'."

        # Case 3: CHANGED
        elif rule.rule_type == "CHANGED":
            # Find the last recorded value in history
            last_history = db.query(MetricHistory).filter(
                MetricHistory.metric_id == metric.id
            ).order_by(MetricHistory.checked_at.desc()).first()

            if last_history is not None:
                if current_value != last_history.value:
                    trigger_alert = True
                    message = f"Metric '{metric.name}' value CHANGED from {last_history.value} to {current_value} on table '{metric.table_name}'."

        # If a rule was breached, check if we need to insert a new alert
        if trigger_alert:
            # Check if there is already an active (uncleared) alert for this rule
            existing_active_alert = db.query(Alert).filter(
                Alert.metric_id == metric.id,
                Alert.alert_rule_id == rule.id,
                Alert.is_cleared == False
            ).first()

            if not existing_active_alert:
                logger.warning(f"ALERT TRIGGERED: {message}")
                alert = Alert(
                    metric_id=metric.id,
                    alert_rule_id=rule.id,
                    trigger_value=current_value,
                    message=message
                )
                db.add(alert)
                db.commit()
        else:
            # Auto-clear active alerts for threshold rules when conditions are no longer met
            if rule.rule_type in ["ABOVE", "BELOW"]:
                existing_active_alert = db.query(Alert).filter(
                    Alert.metric_id == metric.id,
                    Alert.alert_rule_id == rule.id,
                    Alert.is_cleared == False
                ).first()
                if existing_active_alert:
                    logger.info(f"Auto-clearing alert {existing_active_alert.id} for rule {rule.id} (metric '{metric.name}') as condition is no longer breached.")
                    existing_active_alert.is_cleared = True
                    db.commit()

def start_engine():
    """Starts the background evaluation thread."""
    global _running, _thread
    if not _running:
        _running = True
        _thread = threading.Thread(target=evaluate_metrics, daemon=True)
        _thread.start()
        logger.info("Alert Engine Thread spawned.")

def stop_engine():
    """Stops the background evaluation thread."""
    global _running, _thread
    if _running:
        _running = False
        if _thread:
            _thread.join(timeout=2)
            _thread = None
        logger.info("Alert Engine Thread stopped.")
