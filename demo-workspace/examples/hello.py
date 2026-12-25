"""NovaCode 多语言运行示例：Python 任务摘要。"""


class SprintBoard:
    def __init__(self, name):
        self.name = name
        self.tasks = []

    def add(self, title, minutes, priority="normal"):
        self.tasks.append({"title": title, "minutes": minutes, "priority": priority, "done": False})
        return self

    def finish(self, title):
        for task in self.tasks:
            if task["title"] == title:
                task["done"] = True
        return self

    def summary(self):
        done = sum(1 for t in self.tasks if t["done"])
        total_minutes = sum(t["minutes"] for t in self.tasks if not t["done"])
        return f"{self.name}: 共 {len(self.tasks)} 项，已完成 {done} 项，剩余 {total_minutes} 分钟"


def main():
    board = (
        SprintBoard("NovaCode 冲刺")
        .add("设计数据模型", 30, "high")
        .add("补充单元测试", 40)
        .add("整理文档", 20, "low")
        .finish("设计数据模型")
    )
    for index, task in enumerate(board.tasks, 1):
        mark = "[x]" if task["done"] else "[ ]"
        print(f"{index}. {mark} {task['title']} ({task['priority']}, {task['minutes']} 分钟)")
    print(board.summary())


if __name__ == "__main__":
    main()
